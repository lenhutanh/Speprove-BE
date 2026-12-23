import { singleton } from 'tsyringe'
import { MOCK_TEST_STATUS } from '~/modules/practice/public'
import {
  DAY_STATE,
  DAYS_PER_WEEK,
  LEVEL_SAMPLE_PARTS,
  MILESTONE_STATE,
  PATH_PHASE,
  PATH_STAGE,
  REWARD_POINTS,
  TASK_TYPE,
  TEST_OUTCOME,
  TEST_STATE
} from './learning-path.constants'
import type { LearningPathDto, PathLevelDto, PathSessionDto, PathTaskDto, PathWeekDto } from './learning-path.dto'
import type { Level, PathPrices, PathSession, PathTask, WeekState } from './learning-path.type'
import type { SyncedPath } from './path-sync.service'
import { addDays } from './rules/day.util'
import { suggestBand } from './rules/focus.util'
import { rangeOf, testToOffer } from './rules/level-test.util'
import { bandsBeforeExam } from './rules/milestone.util'
import { nextSession } from './rules/progress.util'
import { priceOf, totalPrice } from './rules/recipe.util'
import { roadStops } from './rules/road.util'
import { missingSampleParts } from './rules/week.util'

type PathActivity = {
  /** The finished sessions of the step, oldest first */
  doneInStep: PathSession[]
  /** The question of every answer without a score yet */
  beingScored: string[]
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
      journey: null,
      tight: null,
      news: [],
      balance
    }
  }

  public toResponse(
    synced: SyncedPath,
    { doneInStep, beingScored }: PathActivity,
    prices: PathPrices
  ): LearningPathDto {
    const { path, week, today, balance, recentAnswers } = synced
    const { studyDays, pace, step } = path
    const isPaused = path.builtFor.examDate !== null && path.builtFor.examDate < today
    const session = nextSession(week)
    const suggested = suggestBand(path.level, recentAnswers)

    return {
      stage: isPaused ? PATH_STAGE.PAUSED : path.phase,
      goal: { ...path.builtFor, studyDays, pace },
      level: path.level && this.toLevel(path.level),
      levelHint: suggested === null ? null : { suggested },
      starter: this.toStarter(synced),
      test: this.toTest(synced),
      session: session && this.toSession(session, prices, beingScored),
      week: week && this.toWeek(week),
      step: {
        number: step.number,
        sessionsDone: step.sessionsDone,
        sessionsPlanned: step.sessionsPlanned,
        reward: REWARD_POINTS.STEP,
        stops: roadStops({ step, week, studyDays, today }).map((stop, index) => ({
          ...stop,
          session: doneInStep[index] ? this.toSession(doneInStep[index], prices) : null
        }))
      },
      ...this.toJourney(synced),
      news: path.news,
      balance
    }
  }

  private toLevel({ overall, average, source, fluency, pronunciation, lexical, grammar }: Level): PathLevelDto {
    const isMeasured = average !== null
    return {
      overall,
      source,
      from: isMeasured ? rangeOf(average).from : null,
      to: isMeasured ? rangeOf(average).to : null,
      criteria: isMeasured ? { fluency, pronunciation, lexical, grammar } : null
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

  private toTest({ path, openTest }: SyncedPath): LearningPathDto['test'] {
    if (openTest) {
      const isScoring = openTest.status === MOCK_TEST_STATUS.PROCESSING
      return {
        kind: openTest.kind,
        state: isScoring ? TEST_STATE.SCORING : TEST_STATE.IN_PROGRESS,
        mockTestId: openTest.id
      }
    }
    const kind = testToOffer(path)
    if (!kind) return null

    const last = path.lastTest?.outcome === TEST_OUTCOME.COUNTED ? null : path.lastTest
    const state = last?.outcome === TEST_OUTCOME.FAILED ? TEST_STATE.FAILED : TEST_STATE.SILENT
    return { kind, state: last ? state : TEST_STATE.AVAILABLE, mockTestId: last?.id ?? null }
  }

  private toSession(
    { order, date, minutes, tasks }: PathSession,
    prices: PathPrices,
    beingScored: string[] = []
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
      order,
      date,
      minutes,
      points: totalPrice(tasks, prices),
      tasks: tasks.map((task) => ({ ...this.toTask(task, tasks, prices), scoring: isBeingScored(task) }))
    }
  }

  private toTask(task: PathTask, inSession: PathTask[], prices: PathPrices): Omit<PathTaskDto, 'scoring'> {
    const { id, type, part, doneAt, wordCount, questionId, content, mockType, attemptId, mockTestId, result } = task
    const answer = inSession.find((item) => item.type === TASK_TYPE.ANSWER && item.questionId === questionId)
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
      first:
        type === TASK_TYPE.REDO && answer?.attemptId && answer.result
          ? { attemptId: answer.attemptId, result: answer.result }
          : null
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
        state: session.doneAt ? DAY_STATE.DONE : session === next ? DAY_STATE.NEXT : DAY_STATE.WAITING
      }))
    }
  }

  private toJourney({ path, today }: SyncedPath): Pick<LearningPathDto, 'journey' | 'tight'> {
    if (!path.current) return { journey: null, tight: null }

    const { band: currentBand } = path.current
    const reachable = bandsBeforeExam(path, path.builtFor.examDate, today)
    const open = path.milestones.filter((milestone) => !milestone.passedAt)
    const milestones = path.milestones
      .filter(({ band, passedAt }) => passedAt || band === currentBand || reachable.includes(band))
      .map(({ band, weeks, passedAt }) => ({
        band,
        weeks,
        state: passedAt
          ? MILESTONE_STATE.PASSED
          : band === currentBand
            ? MILESTONE_STATE.CURRENT
            : MILESTONE_STATE.LATER,
        reward: path.rewardedBands.includes(band) ? 0 : REWARD_POINTS.MILESTONE
      }))
    return {
      journey: { milestones },
      tight: reachable.length < open.length ? { reachableBand: reachable.at(-1) ?? null } : null
    }
  }
}
