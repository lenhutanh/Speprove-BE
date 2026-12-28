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
import {
  LatestAnswerDto,
  LearnerResultService,
  LevelTestDto,
  LevelTestService,
  MOCK_TEST_TYPE
} from '~/modules/practice/public'
import {
  LEARNING_PATH_MESSAGES,
  LEARNING_PATH_TOKENS,
  LEVEL_SAMPLE_DAYS,
  PATH_PHASE,
  SESSION_KIND,
  WEEK_KIND
} from './learning-path.constants'
import type { ILearningPathRepository } from './learning-path.repository.interface'
import type {
  Goal,
  Level,
  MilestoneReward,
  PathReminder,
  PathState,
  SaveGoalBodyType,
  StageScore,
  StageState,
  WeekState
} from './learning-path.type'
import { changedWeeks, toPathState, toWeekState } from './learning-path.util'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import type { ILearningStageRepository } from './learning-stage.repository.interface'
import { convertPath, convertWeek, isOldPath } from './rules/convert.util'
import { addDays, startOfDay } from './rules/day.util'
import { isSameGoal, isSameSchedule, newPath, replan } from './rules/goal.util'
import { enteredLevel, isCompleted, readSample, settleTest } from './rules/level-test.util'
import { FIRST_STAGE } from './rules/milestone.util'
import { nextSession, recordAnswers } from './rules/progress.util'
import { refreshReminder } from './rules/reminder.util'
import { stageScoreOf } from './rules/score.util'
import { isExamMonth } from './rules/week.util'
import { isPaused, StageReward, WeekPlanner } from './week-planner.service'

const MAX_TRIES = 3
const MAX_STAGES = 100

export type SyncRequest = {
  goal?: SaveGoalBodyType
  finishedSessionId?: string
  reminder?: Partial<PathReminder>
}

type Version = { id: string; revision: number }

/** `isComplete` is false for a path from before the reminders: it is saved with their defaults. */
type Stored = Version & { path: PathState; week: WeekState | null; isComplete: boolean }

type Draft = {
  today: string
  path: PathState
  week: WeekState | null
  openTest: LevelTestDto | null
  /** The Mini test that was started in this stage */
  miniTest: LevelTestDto | null
  /** One answer for each question the learner has spoken, the newest first */
  latest: LatestAnswerDto[]
  /** The finished stages since the last milestone test, and always the one before the running stage. Newest first */
  stageScores: StageScore[]
  /** The answers that are still needed to estimate the level. Only in the starter phase */
  missingParts: PartKind[]
  balance: number
}

type Changes = {
  weeks: WeekState[]
  stages: StageState[]
  stageRewards: StageReward[]
  milestone: MilestoneReward | null
}

type Reward = { points: number; refId: string; note: ReturnType<typeof LEDGER_NOTE.stepReward> }

export type SyncedPath = Version & Draft

const goalOf = ({ goal }: SyncRequest, stored: Stored | null, account: StudyGoalDto): Goal => {
  if (goal) return { targetBand: goal.targetBand, examDate: goal.examDate?.toISOString().slice(0, 10) ?? null }
  return { targetBand: account.targetBand ?? stored!.path.builtFor.targetBand, examDate: account.examDate }
}

const enteredLevelOf = ({ goal }: SyncRequest, { level }: PathState, now: Date): Level | null =>
  goal?.speakingBand === undefined || goal.speakingBand === level?.overall ? null : enteredLevel(goal.speakingBand, now)

/** Brings the path up to date with what the learner did, each time it is read. Only the reminders run in the background. */
@singleton()
export class PathSyncService {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningPathRepository) private readonly pathRepository: ILearningPathRepository,
    @inject(LEARNING_PATH_TOKENS.ILearningWeekRepository) private readonly weekRepository: ILearningWeekRepository,
    @inject(LEARNING_PATH_TOKENS.ILearningStageRepository) private readonly stageRepository: ILearningStageRepository,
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
      week: week ? toWeekState(week) : null,
      isComplete: Boolean(entity.reminder)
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
    const latest = await this.learnerResultService.listLatestAnswers(userId)
    const known = stored && isOldPath(stored.path) ? await this.convert(userId, stored, latest) : stored
    const { studyDays, pace } = request.goal ?? known!.path
    const start = known?.path ?? newPath({ studyDays, pace }, goal, today)

    const openTest = start.activeTestId ? await this.levelTestService.getById(start.activeTestId) : null
    const settled = settleTest(start, openTest, now)
    this.checkBand(request, start, settled.path.measuredBand)
    const sample = start.phase === PATH_PHASE.STARTER ? await this.readLevelSample(userId, settled.path, now) : null
    const { path: tested, testDoneAt, miniTest } = await this.closeStageTest(userId, start, settled.path, known, today)
    const newLevel = enteredLevelOf(request, start, now) ?? settled.level ?? sample?.level ?? null

    const schedule = { studyDays, pace }
    const isReplanned = newLevel !== null || !isSameGoal(goal, start.builtFor) || !isSameSchedule(schedule, start)
    const planned = isReplanned ? replan(tested, { level: newLevel ?? start.level, goal, schedule, today }) : tested

    const missingParts = sample?.missing ?? []
    const {
      path: moved,
      week,
      lastWeek,
      stages,
      rewards
    } = await this.weekPlanner.advance({
      userId,
      now,
      today,
      path: planned,
      week: known?.week ?? null,
      latest,
      isReplanned: isReplanned || known !== stored,
      wasPaused: isPaused(start, today),
      finishedSessionId: request.finishedSessionId,
      testDoneAt,
      missingParts
    })
    const lastAnswerOn = latest.length > 0 ? vietnamDate(latest[0].submittedAt) : null
    const reminder = { ...refreshReminder(moved, lastAnswerOn, today), ...request.reminder }
    const path = { ...moved, reminder }
    const earned = [settled.reward?.points ?? 0, ...rewards.map((reward) => reward.points)]
    return {
      draft: {
        today,
        path,
        week,
        openTest: path.activeTestId ? openTest : null,
        miniTest: path.step?.miniTestId ? miniTest : null,
        latest,
        stageScores: await this.readStageScores(userId, path, stages),
        missingParts,
        balance: account.balance + earned.reduce((sum, points) => sum + points, 0)
      },
      changes: {
        weeks: changedWeeks(stored?.week ?? null, lastWeek, week),
        stages,
        stageRewards: rewards,
        milestone: settled.reward
      }
    }
  }

  private checkBand({ goal }: SyncRequest, { level }: PathState, measuredBand: number | null): void {
    const band = goal?.speakingBand
    if (band === undefined || band === level?.overall || measuredBand === null || band >= measuredBand) return
    const message = LEARNING_PATH_MESSAGES.BAND_TOO_LOW
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, message, { errors: { speakingBand: message } })
  }

  /** The Mini test, a milestone test (AC31) or a full mock test shortly before the exam closes the test of the stage. */
  private async closeStageTest(
    userId: string,
    before: PathState,
    path: PathState,
    known: Stored | null,
    today: string
  ): Promise<{ path: PathState; testDoneAt: Date | null; miniTest: LevelTestDto | null }> {
    const { step } = path
    if (!step || step.testDoneBy) {
      const isNew = step?.testDoneBy !== before.step?.testDoneBy
      return { path, testDoneAt: isNew ? (path.lastTest?.at ?? null) : null, miniTest: null }
    }
    const miniTest = step.miniTestId ? await this.levelTestService.getById(step.miniTestId) : null
    const done =
      miniTest && isCompleted(miniTest)
        ? { id: miniTest.id, finishedAt: miniTest.finishedAt }
        : await this.findMockTest(userId, path, known?.week ?? null, today)
    if (!done) return { path, testDoneAt: null, miniTest }
    return { path: { ...path, step: { ...step, testDoneBy: done.id } }, testDoneAt: done.finishedAt, miniTest }
  }

  private async findMockTest(userId: string, { builtFor }: PathState, week: WeekState | null, today: string) {
    const session = nextSession(week)
    if (session?.kind !== SESSION_KIND.MINI_TEST || !session.builtAt || !isExamMonth(builtFor.examDate, today)) {
      return null
    }
    const tests = await this.learnerResultService.listCompletedMockTests(userId, session.builtAt)
    for (const test of tests.filter(({ type }) => type === MOCK_TEST_TYPE.FULL_TEST)) {
      const spoken = await this.learnerResultService.listByTest(test.id)
      if (spoken.length * 2 > test.answers) return test
    }
    return null
  }

  private async readStageScores(userId: string, path: PathState, ended: StageState[]): Promise<StageScore[]> {
    const { step, lastTestStep } = path
    if (!step || step.number === FIRST_STAGE) return []
    const from = Math.min(lastTestStep ?? FIRST_STAGE, step.number - 1)
    const saved = await this.stageRepository.findMany(
      { userId, number: { $gte: from } },
      { sort: { number: -1 }, limit: MAX_STAGES }
    )
    return [...ended.toReversed(), ...saved].map(({ number, report, testId }) => ({
      number,
      score: report && stageScoreOf(report),
      testId: report && testId
    }))
  }

  /** What was answered before the first sync of the new version still counts in the old session. */
  private async convert(userId: string, stored: Stored, latest: LatestAnswerDto[]): Promise<Stored> {
    const tests = await this.levelTestService.listCompleted(userId)
    const week = stored.week && {
      ...stored.week,
      sessions: stored.week.sessions.map((session) => recordAnswers(session, latest))
    }
    const path = convertPath(stored.path, week, tests)
    return { ...stored, path, week: week && convertWeek(week, path) }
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
    { weeks, stages, stageRewards, milestone }: Changes,
    { goal }: SyncRequest
  ): Promise<Version | null> {
    const isUnchanged = weeks.length === 0 && isDeepStrictEqual(stored?.path, path)
    if (stored?.isComplete && isUnchanged && !goal) return { id: stored.id, revision: stored.revision }

    try {
      return await this.transactionRunner.run(async () => {
        const version = await this.savePath(userId, stored, path)
        if (!version) return null
        for (const week of weeks) await this.weekRepository.save(userId, week)
        for (const stage of stages) await this.stageRepository.create({ ...stage, userId })
        for (const { points, refId, stage, isTest } of stageRewards) {
          const note = isTest ? LEDGER_NOTE.miniTestReward(stage) : LEDGER_NOTE.stepReward(stage)
          await this.pay(userId, { points, refId, note })
        }
        if (milestone) {
          const { points, testId, band } = milestone
          await this.pay(userId, { points, refId: testId, note: LEDGER_NOTE.milestoneReward(band) })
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
