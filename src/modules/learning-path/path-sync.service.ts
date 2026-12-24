import { isDeepStrictEqual } from 'node:util'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import type { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { vietnamDate } from '~/core/utils/period.util'
import { AccountService, StudyGoalDto } from '~/modules/account/public'
import { CREDIT_LOG_REF_TYPE, LEDGER_NOTE, WalletService } from '~/modules/billing/public'
import type { PartKind } from '~/modules/content/public'
import { LearnerResultService, LevelTestDto, LevelTestService, ScoredAnswerDto } from '~/modules/practice/public'
import {
  LEARNING_PATH_MESSAGES,
  LEARNING_PATH_TOKENS,
  LEVEL_SAMPLE_DAYS,
  PATH_PHASE,
  RECENT_ANSWERS,
  REWARD_POINTS,
  TASK_TYPE,
  WEEK_KIND
} from './learning-path.constants'
import type { ILearningPathRepository } from './learning-path.repository.interface'
import type {
  Goal,
  Level,
  MilestoneReward,
  PathState,
  PathStep,
  SaveGoalBodyType,
  WeekState
} from './learning-path.type'
import { changedWeeks, toPathState, toWeekState } from './learning-path.util'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import { addDays, startOfDay } from './rules/day.util'
import { isSameGoal, isSameSchedule, newPath, replan } from './rules/goal.util'
import { enteredLevel, readSample, settleTest } from './rules/level-test.util'
import { applyResults, closeSessions, completeTask, countSessions, finishSteps, newlyDone } from './rules/progress.util'
import { WeekPlanner } from './week-planner.service'

const MAX_TRIES = 3

export type SyncRequest = { goal?: SaveGoalBodyType; learnedTaskId?: string }

type Version = { id: string; revision: number }

type Stored = Version & { path: PathState; week: WeekState | null }

type Draft = {
  today: string
  path: PathState
  week: WeekState | null
  openTest: LevelTestDto | null
  recentAnswers: ScoredAnswerDto[]
  /** The answers that are still needed to estimate the level. Only in the starter phase */
  missingParts: PartKind[]
  balance: number
}

type Changes = { weeks: WeekState[]; finishedSteps: PathStep[]; milestone: MilestoneReward | null }

type Reward = { points: number; refId: string; note: ReturnType<typeof LEDGER_NOTE.stepReward> }

export type SyncedPath = Version & Draft

const goalOf = ({ goal }: SyncRequest, stored: Stored | null, account: StudyGoalDto): Goal => {
  if (goal) return { targetBand: goal.targetBand, examDate: goal.examDate?.toISOString().slice(0, 10) ?? null }
  return { targetBand: account.targetBand ?? stored!.path.builtFor.targetBand, examDate: account.examDate }
}

const enteredLevelOf = ({ goal }: SyncRequest, { level }: PathState, now: Date): Level | null =>
  goal?.speakingBand === undefined || goal.speakingBand === level?.overall ? null : enteredLevel(goal.speakingBand, now)

/** Brings the path up to date with what the learner did, each time it is read. No job runs in the background. */
@singleton()
export class PathSyncService {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningPathRepository) private readonly pathRepository: ILearningPathRepository,
    @inject(LEARNING_PATH_TOKENS.ILearningWeekRepository) private readonly weekRepository: ILearningWeekRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly weekPlanner: WeekPlanner,
    private readonly accountService: AccountService,
    private readonly walletService: WalletService,
    private readonly learnerResultService: LearnerResultService,
    private readonly levelTestService: LevelTestService
  ) {}

  /** Returns null when the learner has not answered the survey. */
  public async sync(userId: string, request: SyncRequest = {}): Promise<SyncedPath | null> {
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const [stored, account] = await Promise.all([this.load(userId), this.accountService.getGoal(userId)])
      if (!stored && !request.goal) return null

      const { draft, changes } = await this.advance(userId, stored, account, request)
      const version = await this.save(userId, stored, draft, changes, request)
      if (version) return { ...draft, ...version }
    }
    throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.CHANGED_MEANWHILE)
  }

  private async load(userId: string): Promise<Stored | null> {
    const entity = await this.pathRepository.findOne({ userId })
    if (!entity) return null
    const kind = entity.phase === PATH_PHASE.STARTER ? WEEK_KIND.STARTER : WEEK_KIND.PATH
    const [week] = await this.weekRepository.findLatest(userId, kind, 1)
    return {
      id: entity.id,
      revision: entity.revision,
      path: toPathState(entity),
      week: week ? toWeekState(week) : null
    }
  }

  private async advance(
    userId: string,
    stored: Stored | null,
    account: StudyGoalDto,
    request: SyncRequest
  ): Promise<{ draft: Draft; changes: Changes }> {
    const now = new Date()
    const today = vietnamDate(now)
    const goal = goalOf(request, stored, account)
    const { studyDays, pace } = request.goal ?? stored!.path
    const start = stored?.path ?? newPath({ studyDays, pace }, goal, today)

    const [openTest, recentAnswers, recorded] = await Promise.all([
      start.activeTestId ? this.levelTestService.getById(start.activeTestId) : null,
      this.learnerResultService.listScored(userId, { limit: RECENT_ANSWERS, withWords: true }),
      stored?.week ? this.recordResults(userId, stored.week, request.learnedTaskId, now) : null
    ])
    const settled = settleTest(start, openTest, now)
    const sample = start.phase === PATH_PHASE.STARTER ? await this.readLevelSample(userId, settled.path, now) : null
    const newLevel = enteredLevelOf(request, start, now) ?? settled.level ?? sample?.level ?? null

    const counted = finishSteps(countSessions(settled.path, newlyDone(stored?.week ?? null, recorded)), now)
    const schedule = { studyDays, pace }
    const isReplanned = newLevel !== null || !isSameGoal(goal, start.builtFor) || !isSameSchedule(schedule, start)
    const planned = isReplanned
      ? finishSteps(replan(counted.path, { level: newLevel ?? start.level, goal, schedule, today }), now)
      : { path: counted.path, finished: [] }

    const { path } = planned
    const missingParts = sample?.missing ?? []
    const finishedSteps = [...counted.finished, ...planned.finished]
    const week = await this.weekPlanner.plan({
      userId,
      now,
      today,
      path,
      latest: recorded,
      isReplanned,
      recentAnswers,
      missingParts,
      balance: account.balance
    })
    return {
      draft: {
        today,
        path,
        week,
        openTest: path.activeTestId ? openTest : null,
        recentAnswers,
        missingParts,
        balance:
          account.balance + finishedSteps.length * REWARD_POINTS.STEP + (settled.reward ? REWARD_POINTS.MILESTONE : 0)
      },
      changes: { weeks: changedWeeks(stored?.week ?? null, recorded, week), finishedSteps, milestone: settled.reward }
    }
  }

  private async recordResults(userId: string, week: WeekState, learnedTaskId: string | undefined, now: Date) {
    const open = week.sessions.filter((session) => !session.doneAt)
    if (open.length === 0) return week

    const since = new Date(Math.min(...open.map((session) => session.builtAt.getTime())))
    const waitsForMock = open.some(({ tasks }) => tasks.some((task) => task.type === TASK_TYPE.MOCK))
    const [answers, mockTests] = await Promise.all([
      this.learnerResultService.listScored(userId, { since }),
      waitsForMock ? this.learnerResultService.listCompletedMockTests(userId, since) : []
    ])
    const recorded = applyResults(week, answers, mockTests)
    return closeSessions(learnedTaskId ? completeTask(recorded, learnedTaskId, now) : recorded)
  }

  private async readLevelSample(userId: string, { activeTestId }: PathState, now: Date) {
    const since = startOfDay(addDays(vietnamDate(now), -LEVEL_SAMPLE_DAYS))
    const answers = await this.learnerResultService.listScored(userId, { since, withWords: true })
    // The answers of an open test wait for its result, which is a better measure
    return readSample(
      answers.filter((answer) => activeTestId === null || answer.mockTestId !== activeTestId),
      now
    )
  }

  /** Returns null when another request saved first: the caller reads again. */
  private async save(
    userId: string,
    stored: Stored | null,
    { path }: Draft,
    { weeks, finishedSteps, milestone }: Changes,
    { goal }: SyncRequest
  ): Promise<Version | null> {
    const isUnchanged = weeks.length === 0 && isDeepStrictEqual(stored?.path, path)
    if (stored && isUnchanged && !goal) return { id: stored.id, revision: stored.revision }

    try {
      return await this.transactionRunner.run(async () => {
        const version = await this.savePath(userId, stored, path)
        if (!version) return null
        for (const week of weeks) await this.weekRepository.save(userId, week)
        for (const { id, number } of finishedSteps) {
          await this.pay(userId, { points: REWARD_POINTS.STEP, refId: id, note: LEDGER_NOTE.stepReward(number) })
        }
        if (milestone) {
          const note = LEDGER_NOTE.milestoneReward(milestone.band)
          await this.pay(userId, { points: REWARD_POINTS.MILESTONE, refId: milestone.testId, note })
        }
        if (goal) await this.accountService.updateGoal(userId, goal)
        return version
      })
    } catch (error) {
      if (isDuplicateKeyError(error)) return null
      throw error
    }
  }

  private async savePath(userId: string, stored: Stored | null, path: PathState): Promise<Version | null> {
    if (!stored) {
      const { id, revision } = await this.pathRepository.create({ ...path, userId })
      return { id, revision }
    }
    const isSaved = await this.pathRepository.saveIfCurrent(stored.id, stored.revision, path)
    return isSaved ? { id: stored.id, revision: stored.revision + 1 } : null
  }

  private async pay(userId: string, { points, refId, note }: Reward): Promise<void> {
    await this.walletService.grant({ userId, points, refType: CREDIT_LOG_REF_TYPE.REWARD, refId, ...note })
  }
}
