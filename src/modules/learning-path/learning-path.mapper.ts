import { singleton } from 'tsyringe'
import type { Entity } from '~/core/persistence/entity.util'
import { PART_KIND } from '~/modules/content/public'
import { MOCK_TEST_TYPE } from '~/modules/practice/public'
import {
  DAY_STATE,
  DAYS_PER_WEEK,
  LEVEL_SAMPLE_PARTS,
  MILESTONE_STATE,
  PATH_PHASE,
  PATH_STAGE,
  REWARD_POINTS,
  SESSION_KIND,
  SESSION_STATE,
  SessionState,
  TASK_TYPE,
  TEST_OUTCOME,
  TEST_STATE,
  WEEK_KIND
} from './learning-path.constants'
import type {
  LearningPathDto,
  PathLevelDto,
  PathSessionDto,
  PathTaskDto,
  PathWeekDto,
  SessionTestDto,
  WeekHistoryDto
} from './learning-path.dto'
import type { Level, PathPrices, PathSession, PathTask, WeekState } from './learning-path.type'
import type { LearningWeekType } from './learning-week.model'
import type { SyncedPath } from './path-sync.service'
import { isPaused } from './week-planner.service'
import { addDays, daysBetween } from './rules/day.util'
import { encourage } from './rules/encourage.util'
import { suggestBand } from './rules/focus.util'
import { miniTestState, offerPrice, rangeOf, testStateOf, testToOffer } from './rules/level-test.util'
import { bandsBeforeExam, tightness } from './rules/milestone.util'
import { nextSession } from './rules/progress.util'
import { roadStops } from './rules/road.util'
import { practiceAverage } from './rules/score.util'
import { rewardsOf } from './rules/stage.util'
import { priceOf, totalPrice } from './rules/task.util'
import { isExamMonth, missingSampleParts } from './rules/week.util'

type PathActivity = Pick<LearningPathDto, 'review'> & {
  /** The finished sessions of the stage, oldest first */
  doneInStep: PathSession[]
  /** The question of every answer without a score yet */
  beingScored: string[]
  unitNames: ReadonlyMap<string, string>
}

@singleton()
export class LearningPathMapper {
  public toSurveyResponse(balance: number): LearningPathDto {
    return {
      stage: PATH_STAGE.SURVEY,
      goal: null,
      level: null,
      levelHint: null,
      starter: null,
      test: null,
      session: null,
      week: null,
      step: null,
      review: [],
      encouragement: null,
      journey: null,
      tight: null,
      news: [],
      reminder: null,
      balance
    }
  }

  public toResponse(
    synced: SyncedPath,
    { doneInStep, beingScored, unitNames, review }: PathActivity,
    prices: PathPrices
  ): LearningPathDto {
    const { path, week, today, balance, latest, stageScores } = synced
    const { studyDays, pace } = path
    const session = nextSession(week)
    const suggested = suggestBand(path, latest)
    const practice = path.step && practiceAverage(latest, path.step.scoresFrom)
    const stageScore = stageScores[0]?.score ?? null

    return {
      stage: isPaused(path, today) ? PATH_STAGE.PAUSED : path.phase,
      goal: { ...path.builtFor, studyDays, pace },
      level: path.level && {
        ...this.toLevel(path.level, path.measuredBand),
        practice,
        stageScore
      },
      levelHint: suggested === null ? null : { suggested },
      starter: this.toStarter(synced),
      test: this.toTest(synced, prices),
      // A session that no forecast can fill yet is not shown
      session: session?.builtAt
        ? {
            ...this.toSession(session, prices, { beingScored, unitNames }),
            test: this.toSessionTest(session, synced, prices)
          }
        : null,
      week: week && this.toWeek(week),
      step: this.toStep(synced, { doneInStep, unitNames }, prices),
      review,
      encouragement: encourage(path, stageScore ?? practice),
      ...this.toJourney(synced),
      news: path.news,
      reminder: { isOn: path.reminder.isOn, hour: path.reminder.hour },
      balance
    }
  }

  public toHistory(week: Entity<LearningWeekType>, prices: PathPrices, { path, today }: SyncedPath): WeekHistoryDto {
    const { id, kind, startDate, band, focus, sessions } = week
    const endDate = addDays(startDate, DAYS_PER_WEEK - 1)
    const isOver = endDate < today
    const isStarter = kind === WEEK_KIND.STARTER
    return {
      id,
      kind,
      number: isStarter ? null : daysBetween(path.startDate, startDate) / DAYS_PER_WEEK + 1,
      startDate,
      endDate,
      band,
      focus,
      sessions: sessions
        .map((session) => ({ ...this.toSession(session, prices), state: this.toSessionState(session, isOver) }))
        // The real path took the place of the starter sessions that were left
        .filter(({ state }) => !isStarter || state === SESSION_STATE.DONE || state === SESSION_STATE.STARTED)
    }
  }

  private toStep(
    { path, week, today, latest, stageScores }: SyncedPath,
    { doneInStep: done, unitNames }: Pick<PathActivity, 'doneInStep' | 'unitNames'>,
    prices: PathPrices
  ): LearningPathDto['step'] {
    const { step, studyDays } = path
    if (!step) return null
    const { number, sessionsDone, sessionsPlanned, themes, focus } = step
    const latestByQuestion = new Map(latest.map((answer) => [answer.questionId, answer]))
    const withLatest = (session: PathSession): PathSession => ({
      ...session,
      tasks: session.tasks.map((task) => {
        if (!task.questionId || !task.doneAt) return task
        const newer = latestByQuestion.get(task.questionId)
        if (!newer || newer.id === task.attemptId || newer.submittedAt <= task.doneAt) return task
        const before =
          task.before ?? (task.attemptId && task.result ? { attemptId: task.attemptId, result: task.result } : null)
        return { ...task, before, attemptId: newer.id, result: newer.summary }
      })
    })
    return {
      number,
      sessionsDone,
      sessionsPlanned,
      themes,
      focus,
      rewards: rewardsOf(step),
      lastTestId: stageScores[0]?.testId ?? null,
      stops: roadStops({ step, week, studyDays, today }).map((stop, index) => ({
        ...stop,
        session: done[index] ? this.toSession(withLatest(done[index]), prices, { unitNames }) : null
      }))
    }
  }

  private toSessionState({ doneAt, tasks }: PathSession, isOver: boolean): SessionState {
    if (doneAt) return SESSION_STATE.DONE
    if (tasks.some((task) => task.doneAt)) return SESSION_STATE.STARTED
    return isOver ? SESSION_STATE.MISSED : SESSION_STATE.OPEN
  }

  private toLevel(
    { overall, average, source, fluency, pronunciation, lexical, grammar }: Level,
    measured: number | null
  ): Omit<PathLevelDto, 'practice' | 'stageScore'> {
    const isMeasured = average !== null
    return {
      overall,
      source,
      from: isMeasured ? rangeOf(average).from : null,
      to: isMeasured ? rangeOf(average).to : null,
      criteria: isMeasured ? { fluency, pronunciation, lexical, grammar } : null,
      measured
    }
  }

  private toStarter({ path, missingParts }: SyncedPath): LearningPathDto['starter'] {
    if (path.phase !== PATH_PHASE.STARTER) return null
    const answered = missingSampleParts(missingParts)
    return {
      parts: LEVEL_SAMPLE_PARTS.map((part) => {
        const index = answered.indexOf(part)
        if (index !== -1) answered.splice(index, 1)
        return { part, done: index !== -1 }
      })
    }
  }

  private toTest(synced: SyncedPath, prices: PathPrices): LearningPathDto['test'] {
    const { path, openTest } = synced
    if (openTest) return { kind: openTest.kind, state: testStateOf(openTest), mockTestId: openTest.id, points: 0 }

    const offer = testToOffer(synced)
    if (!offer) return null
    const { lastTest } = path
    const silentId = lastTest?.kind === offer.kind && lastTest.outcome === TEST_OUTCOME.SILENT ? lastTest.id : null
    return {
      kind: offer.kind,
      state: silentId ? TEST_STATE.SILENT : TEST_STATE.AVAILABLE,
      mockTestId: silentId,
      points: offerPrice(offer, path, prices)
    }
  }

  private toSessionTest(
    { kind }: PathSession,
    { path, miniTest, today }: SyncedPath,
    { fullTest }: PathPrices
  ): SessionTestDto | null {
    if (kind !== SESSION_KIND.MINI_TEST) return null
    return {
      state: miniTestState(miniTest),
      mockTestId: miniTest?.id ?? null,
      mock: isExamMonth(path.builtFor.examDate, today) ? { type: MOCK_TEST_TYPE.FULL_TEST, points: fullTest } : null
    }
  }

  private toSession(
    { id, kind, number, order, date, minutes, tasks }: PathSession,
    prices: PathPrices,
    { beingScored = [], unitNames }: Partial<Pick<PathActivity, 'beingScored' | 'unitNames'>> = {}
  ): PathSessionDto {
    const waiting = [...beingScored]
    const isBeingScored = ({ doneAt, questionId, type }: PathTask) => {
      if (doneAt || !questionId || type === TASK_TYPE.VOCAB) return false
      const index = waiting.indexOf(questionId)
      // One answer counts for one task: a question and its repeat are two
      if (index !== -1) waiting.splice(index, 1)
      return index !== -1
    }
    return {
      id: id ?? null,
      kind: kind ?? SESSION_KIND.MIXED,
      number: number ?? null,
      order,
      date,
      minutes,
      points: totalPrice(tasks, prices),
      tasks: tasks.map((task) => ({
        ...this.toTask(task, tasks, prices),
        unitName: (task.part !== PART_KIND.TWO && task.unitId && unitNames?.get(task.unitId)) || null,
        scoring: isBeingScored(task)
      })),
      test: null
    }
  }

  private toTask(task: PathTask, inSession: PathTask[], prices: PathPrices): Omit<PathTaskDto, 'scoring' | 'unitName'> {
    const { id, type, part, doneAt, wordCount, questionId, content, mockType, attemptId, mockTestId, result } = task
    const answer = inSession.find((item) => item.type === TASK_TYPE.ANSWER && item.questionId === questionId)
    // The first version compared a repeat with the answer of the same session
    const repeated =
      type === TASK_TYPE.REDO && answer?.attemptId && answer.result
        ? { attemptId: answer.attemptId, result: answer.result }
        : null
    return {
      id,
      type,
      part,
      points: priceOf(task, prices),
      done: doneAt !== null,
      wordCount,
      question: questionId
        ? {
            id: questionId,
            unitId: task.unitId,
            forecastQuestionId: task.forecastQuestionId,
            forecastSlug: task.forecastSlug,
            content: content ?? ''
          }
        : null,
      mockType,
      attemptId,
      mockTestId,
      result,
      first: task.before ?? repeated
    }
  }

  private toWeek(week: WeekState): PathWeekDto {
    const next = nextSession(week)
    return {
      startDate: week.startDate,
      endDate: addDays(week.startDate, DAYS_PER_WEEK - 1),
      sessionsDone: week.sessions.filter((session) => session.doneAt).length,
      sessionsPlanned: week.sessions.length,
      focus: week.focus,
      days: week.sessions.map((session) => ({
        date: session.date,
        kind: session.kind,
        state: session.doneAt ? DAY_STATE.DONE : session === next ? DAY_STATE.NEXT : DAY_STATE.WAITING
      }))
    }
  }

  private toJourney({ path, today }: SyncedPath): Pick<LearningPathDto, 'journey' | 'tight'> {
    if (!path.current) return { journey: null, tight: null }

    const { band: currentBand } = path.current
    const reachable = bandsBeforeExam(path, path.builtFor.examDate, today)
    const milestones = path.milestones
      .filter(({ band, passedAt }) => passedAt || band === currentBand || reachable.includes(band))
      .map(({ band, weeks, passedAt }) => ({
        band,
        weeks,
        passedAt,
        state: passedAt
          ? MILESTONE_STATE.PASSED
          : band === currentBand
            ? MILESTONE_STATE.CURRENT
            : MILESTONE_STATE.LATER,
        reward: path.rewardedBands.includes(band) ? 0 : REWARD_POINTS.MILESTONE
      }))
    return {
      journey: { milestones },
      // After the exam the page asks for a new date instead
      tight: isPaused(path, today) ? null : tightness(path, path.builtFor.examDate, today)
    }
  }
}
