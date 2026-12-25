import { singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { CatalogDto, ContentUnitService, PART_KIND, PartKind, QuestionService } from '~/modules/content/public'
import { vietnamDate } from '~/core/utils/period.util'
import { LatestAnswerDto, LearnerResultService } from '~/modules/practice/public'
import { LEARNING_PATH_MESSAGES, PATH_PHASE, SESSION_KIND, TASK_TYPE, WEEK_KIND } from './learning-path.constants'
import type { PathSession, PathState, PathTask, StageState, WeekState } from './learning-path.type'
import { PathReviewService } from './path-review.service'
import { ContentChoice } from './rules/content-choice.util'
import { weekStartOn } from './rules/day.util'
import { minutesPerSession } from './rules/milestone.util'
import { hasNewQuestions } from './rules/plan.util'
import {
  closeWhenDone,
  countInMilestone,
  hasDoneTask,
  nextSession,
  recordAnswers,
  replaceSession,
  studiedMinutes
} from './rules/progress.util'
import { pickForReview } from './rules/review.util'
import {
  finishStage,
  firstStageScores,
  hasEarnedSessions,
  practicedQuestions,
  rewardsOf,
  startStage
} from './rules/stage.util'
import { openTask, reviewTask } from './rules/task.util'
import { sessionSizeOf } from './rules/theme.util'
import {
  answeredSessions,
  buildStarterSessions,
  daysWithoutVisit,
  isExamMonth,
  layOutSessions,
  openParts,
  openQuestions
} from './rules/week.util'

type PlanInput = {
  userId: string
  now: Date
  today: string
  path: PathState
  /** The latest saved week */
  week: WeekState | null
  /** One answer for each question the learner has spoken, the newest first */
  latest: LatestAnswerDto[]
  /** The study days, the pace or the band changed, or the week comes from an older version */
  isReplanned: boolean
  /** The path had stopped, because the exam was over */
  wasPaused: boolean
  /** The session that the learner closes by hand */
  finishedSessionId?: string
  /** The question that the learner does not want */
  swappedTaskId?: string
  /** When the test of the stage was finished, when this sync has just found it */
  testDoneAt: Date | null
  missingParts: PartKind[]
}

/** A stage pays once for its sessions and once for its test. */
export type StageReward = { points: number; refId: string; stage: number; isTest: boolean }

export type Progress = {
  path: PathState
  /** The week that contains today. Null while the path is paused, or without any content */
  week: WeekState | null
  /** The week before, with what was still done in it */
  lastWeek: WeekState | null
  stages: StageState[]
  rewards: StageReward[]
}

type Run = PlanInput & Progress & { getCatalog: () => Promise<CatalogDto | null> }

const orNull = (week: WeekState): WeekState | null => (week.sessions.length > 0 ? week : null)

export const isPaused = ({ builtFor }: PathState, today: string): boolean =>
  builtFor.examDate !== null && builtFor.examDate < today

/** Moves the path forward: closes the sessions that are done, opens the next one, ends stages and starts weeks. */
@singleton()
export class WeekPlanner {
  constructor(
    private readonly contentUnitService: ContentUnitService,
    private readonly questionService: QuestionService,
    private readonly pathReviewService: PathReviewService,
    private readonly learnerResultService: LearnerResultService
  ) {}

  public async advance(input: PlanInput): Promise<Progress> {
    const { path, today } = input
    let catalog: Promise<CatalogDto | null> | null = null
    const getCatalog = () => (catalog ??= this.contentUnitService.getCatalog())
    const run: Run = { ...input, lastWeek: null, stages: [], rewards: [], getCatalog }

    if (isPaused(path, today)) return { ...run, week: null }
    if (path.phase !== PATH_PHASE.STARTER && run.week?.kind === WEEK_KIND.STARTER) {
      run.lastWeek = this.record(run.week, run.latest)
      run.week = null
    }

    if (path.phase === PATH_PHASE.STARTER) await this.advanceStarter(run)
    else await this.advanceStage(run)
    if (run.swappedTaskId) await this.swap(run, run.swappedTaskId)
    return run
  }

  /** A cue card takes its Part 3 questions along, except the ones that were already spoken (AC48). */
  private async swap(run: Run, taskId: string): Promise<void> {
    const session = nextSession(run.week)
    const task = session?.tasks.find(({ id }) => id === taskId)
    const beingScored = await this.learnerResultService.listQuestionsBeingScored(run.userId)
    const isOpen = ({ type, doneAt, questionId }: PathTask) =>
      type === TASK_TYPE.ANSWER && !doneAt && !beingScored.includes(questionId!)
    if (!session || !task || !isOpen(task)) {
      throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.TASK_NOT_OPEN)
    }

    const isOfCard = (item: PathTask) =>
      task.part === PART_KIND.TWO && item.part === PART_KIND.THREE && item.unitId === task.unitId && isOpen(item)
    const gone = session.tasks.filter((item) => item === task || isOfCard(item))
    const choice = await this.createChoice(run, run.week!.sessions)
    const added = choice?.swap(task, gone.length - 1) ?? []
    if (added.length === 0) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.NO_OTHER_QUESTION)

    const tasks = session.tasks.flatMap((item) => {
      if (item === task) return added.map((planned) => openTask(planned))
      return gone.includes(item) ? [] : [item]
    })
    run.week = replaceSession(run.week!, { ...session, tasks })
  }

  private async advanceStarter(run: Run): Promise<void> {
    const { path, missingParts, now, today, latest } = run
    const startDate = weekStartOn(path.startDate, today)
    const saved = run.week?.startDate === startDate ? this.record(run.week, latest) : null
    if (run.week && !saved) run.lastWeek = this.record(run.week, latest, startDate)
    run.week = saved
    if (saved && !run.isReplanned && openParts(saved).join() === missingParts.join()) {
      const hidden = await Promise.all(saved.sessions.map((session) => this.findHidden(session)))
      if (hidden.flat().length === 0) return
    }

    const kept = saved ? answeredSessions(saved.sessions, now) : []
    const choice = await this.createChoice(run, kept)
    if (!choice) return
    const { studyDays } = path
    const sessions = buildStarterSessions({ startDate, today, now, studyDays, missing: missingParts, choice, kept })
    const week = { kind: WEEK_KIND.STARTER, startDate, band: null, focus: null, sessions }
    // A forecast without some part cannot fill the sample: the week that has all it can offer stays
    if (saved && !run.isReplanned && openParts(week).join() === openParts(saved).join()) return
    run.week = orNull(week)
  }

  private record(week: WeekState, latest: LatestAnswerDto[], until?: string): WeekState {
    return { ...week, sessions: week.sessions.map((session) => closeWhenDone(recordAnswers(session, latest, until))) }
  }

  private async advanceStage(run: Run): Promise<void> {
    const { now, today, latest } = run
    const startDate = weekStartOn(run.path.startDate, today)
    const saved = run.week
    if (!run.path.step) {
      const scores = firstStageScores(latest)
      run.path = startStage(run.path, { now, latest, scores, catalog: await run.getCatalog() })
    }
    if (saved && saved.startDate < startDate) await this.leaveWeek(run, saved, startDate)
    if (!run.week) this.layOut(run, startDate, [])
    else if (run.isReplanned) {
      const recorded = run.week.sessions.map((session) => recordAnswers(session, latest))
      this.layOut(run, startDate, this.withoutUntouched(recorded))
    }

    await this.goOn(run, startDate)
    run.week = run.week && orNull(run.week)
  }

  /** What was done in time counts in the old week. The session that was open moves on with its answers (AC18). */
  private async leaveWeek(run: Run, old: WeekState, startDate: string): Promise<void> {
    const open = nextSession(old)
    if (open) {
      const recorded = this.closeByTest(run, closeWhenDone(recordAnswers(open, run.latest, startDate)), startDate)
      run.week = replaceSession(old, recorded)
      if (recorded.doneAt) await this.complete(run, recorded)
    }
    run.lastWeek = run.week
    const left = run.week!.sessions.filter((session) => !session.doneAt)
    const daysAway = run.wasPaused ? 0 : daysWithoutVisit(old.startDate, startDate, run.path.studyDays)
    run.path = { ...run.path, step: { ...run.path.step!, missed: run.path.step!.missed + left.length + daysAway } }
    this.layOut(
      run,
      startDate,
      left.filter((session) => session.builtAt)
    )
  }

  private layOut(run: Run, startDate: string, sessions: PathSession[]): void {
    const { path, today } = run
    const { step, studyDays, pace, current } = path
    run.week = {
      kind: WEEK_KIND.PATH,
      startDate,
      band: current?.band ?? null,
      focus: step!.focus,
      sessions: layOutSessions({
        sessions,
        step: step!,
        studyDays,
        startDate,
        today,
        minutes: minutesPerSession(pace)
      })
    }
  }

  /** A session without an answer yet gets new questions: the learner has another pace or band now (AC20, AC30). */
  private withoutUntouched(sessions: PathSession[]): PathSession[] {
    return sessions.map((session) => (session.doneAt || hasDoneTask(session) ? session : this.closed(session)))
  }

  private closed(session: PathSession): PathSession {
    return session.kind === SESSION_KIND.MINI_TEST ? session : { ...session, builtAt: null, tasks: [] }
  }

  /** Closes the first open session when it is done, and opens the one after it, until one is not done (AC13). */
  private async goOn(run: Run, startDate: string): Promise<void> {
    for (let session = nextSession(run.week); session; session = nextSession(run.week)) {
      // Read first, so an answer from before today is not lost when the session gets other questions
      const opened = await this.open(run, recordAnswers(session, run.latest))
      const current = this.closeByTest(run, closeWhenDone(recordAnswers(opened, run.latest)))
      const isFinished = current.id === run.finishedSessionId && current.builtAt !== null && !current.doneAt
      const settled = isFinished ? { ...current, doneAt: run.now } : current
      run.week = replaceSession(run.week!, settled)
      if (!settled.doneAt) return

      const { number } = run.path.step!
      await this.complete(run, settled)
      if (run.path.step!.number !== number) this.layOut(run, startDate, run.week!.sessions)
    }
  }

  /** A test that was finished before the new week began still belongs to the old one. */
  private closeByTest({ path, testDoneAt, now }: Run, session: PathSession, until?: string): PathSession {
    if (session.kind !== SESSION_KIND.MINI_TEST || !session.builtAt || !path.step!.testDoneBy) return session
    const doneAt = testDoneAt ?? now
    return until && vietnamDate(doneAt) >= until ? session : { ...session, doneAt }
  }

  private async complete(run: Run, session: PathSession): Promise<void> {
    const { path } = run
    const minutes = studiedMinutes(session, path.step!.testDoneBy !== null)
    const step = { ...path.step!, sessionsDone: path.step!.sessionsDone + 1 }
    run.path = { ...path, step, current: countInMilestone(path, minutes) }

    if (!step.sessionsRewarded && hasEarnedSessions(step)) {
      run.path.step = { ...step, sessionsRewarded: true }
      run.rewards.push({ points: rewardsOf(step).sessions, refId: step.id, stage: step.number, isTest: false })
    }
    if (step.sessionsDone >= step.sessionsPlanned) await this.endStage(run)
  }

  private async endStage(run: Run): Promise<void> {
    const { now, latest, userId } = run
    const { testDoneBy, testRewardId, number } = run.path.step!
    const test = testDoneBy && {
      answers: await this.learnerResultService.listByTest(testDoneBy),
      latestBefore: await this.learnerResultService.listLatestAnswers(userId, { exceptTestId: testDoneBy })
    }
    const points = rewardsOf(run.path.step!).test
    if (test && points > 0) run.rewards.push({ points, refId: testRewardId, stage: number, isTest: true })

    const { path, stage } = finishStage(run.path, { now, latest, catalog: await run.getCatalog(), test: test || null })
    run.path = path
    run.stages.push(stage)
  }

  /** Gives a session its questions when it is the next one, and replaces the ones that an administrator took away. */
  private async open(run: Run, session: PathSession): Promise<PathSession> {
    const { now, today, path } = run
    const minutes = minutesPerSession(path.pace)
    if (session.kind === SESSION_KIND.MINI_TEST) return session.builtAt ? session : { ...session, builtAt: now }
    if (session.kind === SESSION_KIND.REVIEW) {
      const isFresh = session.builtAt && (hasDoneTask(session) || vietnamDate(session.builtAt) === today)
      return isFresh ? session : { ...session, minutes, builtAt: now, tasks: await this.reviewTasks(run) }
    }
    if (session.builtAt) return await this.replaceHidden(run, session)

    const tasks = await this.newTasks(run, session)
    return tasks.length > 0 ? { ...session, minutes, builtAt: now, tasks } : session
  }

  private async reviewTasks({ path, latest, today }: Run): Promise<PathTask[]> {
    const items = await this.pathReviewService.suggest(path, latest, today)
    const withPart = items.map((item) => ({ ...item, part: item.answer.part }))
    return pickForReview(withPart, path.pace).map(({ answer, link }) => reviewTask(answer, link))
  }

  private async newTasks(run: Run, session: PathSession): Promise<PathTask[]> {
    const others = run.week!.sessions.filter((item) => item.id !== session.id)
    const choice = await this.createChoice(run, others)
    if (!choice) return []
    const size = sessionSizeOf(run.path.pace, run.path.level!.overall)
    const planned = choice.session(session.kind, size)
    // A forecast without some part must not stop the path
    const tasks = planned.length > 0 ? planned : choice.session(SESSION_KIND.PART_1, size)
    return tasks.map((task) => openTask(task))
  }

  private async replaceHidden(run: Run, session: PathSession): Promise<PathSession> {
    const hidden = await this.findHidden(session)
    if (hidden.length === 0) return session
    if (!hasDoneTask(session) && hasNewQuestions(session.kind) && session.kind !== SESSION_KIND.MIXED) {
      const tasks = await this.newTasks(run, session)
      return tasks.length > 0 ? { ...session, tasks } : session
    }

    const isHidden = ({ questionId, doneAt }: PathTask) => !doneAt && questionId !== null && hidden.includes(questionId)
    const choice = await this.createChoice(run, run.week!.sessions)
    if (!choice) return session
    const tasks = session.tasks.flatMap((task) =>
      isHidden(task) ? choice.another(task).map((item) => openTask(item)) : [task]
    )
    return tasks.length > 0 ? { ...session, tasks } : session
  }

  private async findHidden(session: PathSession): Promise<string[]> {
    const questions = openQuestions(session)
    const [hidden, removedLinks] = await Promise.all([
      this.questionService.findHiddenIds([...questions.keys()]),
      this.contentUnitService.findRemovedLinkIds([...questions.values()].filter((id) => id !== null))
    ])
    const removed = [...questions].filter(([, linkId]) => linkId !== null && removedLinks.includes(linkId))
    return [...hidden, ...removed.map(([questionId]) => questionId)]
  }

  private async createChoice({ path, latest, today, getCatalog }: Run, inWeek: PathSession[]) {
    const catalog = await getCatalog()
    if (!catalog) return null
    return new ContentChoice({
      catalog,
      practiced: practicedQuestions(latest),
      usedQuestionIds: inWeek.flatMap((session) => session.tasks.flatMap((task) => task.questionId ?? [])),
      themeIds: path.step?.themes.map((theme) => theme.id) ?? [],
      stageStartedAt: path.step?.startedAt ?? null,
      level: path.level?.overall ?? null,
      isExamMonth: isExamMonth(path.builtFor.examDate, today),
      random: Math.random
    })
  }
}
