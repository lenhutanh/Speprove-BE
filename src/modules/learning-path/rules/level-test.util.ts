import { vietnamDate } from '~/core/utils/period.util'
import {
  aggregateResult,
  CRITERIA,
  Criterion,
  LEVEL_TEST_TYPE,
  LevelTestDto,
  LevelTestKind,
  MOCK_TEST_STATUS,
  MockTestResultDto,
  ScoredAnswerDto
} from '~/modules/practice/public'
import {
  BAND,
  DAYS_PER_WEEK,
  LEVEL_SOURCE,
  LevelSource,
  NEWS_TYPE,
  REWARD_POINTS,
  SILENT_TESTS_MAX,
  TEST_OUTCOME,
  TEST_STATE,
  TestOutcome,
  TestState
} from '../learning-path.constants'
import type {
  Level,
  MilestoneReward,
  PathNews,
  PathPrices,
  PathState,
  PathStep,
  StageScore
} from '../learning-path.type'
import { daysBetween } from './day.util'
import { bandsBetween, milestoneOffer } from './milestone.util'
import { hasMiniTest } from './plan.util'
import { addNews } from './progress.util'
import { missingSampleParts } from './week.util'

type Measured = Pick<MockTestResultDto, 'overall' | 'average' | 'fluency' | 'pronunciation' | 'lexical' | 'grammar'>

const measuredLevel = (result: Measured, source: LevelSource, at: Date): Level => ({
  overall: Math.max(BAND.MIN, result.overall ?? BAND.MIN),
  average: result.average,
  fluency: result.fluency,
  pronunciation: result.pronunciation,
  lexical: result.lexical,
  grammar: result.grammar,
  source,
  at
})

export const enteredLevel = (overall: number, at: Date): Level => ({
  overall,
  average: null,
  fluency: null,
  pronunciation: null,
  lexical: null,
  grammar: null,
  source: LEVEL_SOURCE.ENTERED,
  at
})

/** The half band that holds the unrounded average, for a text like "5.0 to 5.5". */
export const rangeOf = (average: number): { from: number; to: number } => {
  const from = Math.min(BAND.MAX - BAND.STEP, Math.floor(average / BAND.STEP) * BAND.STEP)
  return { from, to: from + BAND.STEP }
}

/** The newest answers with words that make a level sample. It is complete when nothing is missing. */
export const readSample = (answers: ScoredAnswerDto[], now: Date) => {
  const wanted = missingSampleParts([])
  const picked = answers.filter((answer) => {
    const index = answer.isWordless ? -1 : wanted.findIndex((part) => part === answer.part)
    if (index !== -1) wanted.splice(index, 1)
    return index !== -1
  })
  const missing = missingSampleParts(picked.map((answer) => answer.part))
  const level = missing.length === 0 ? measuredLevel(aggregateResult(picked), LEVEL_SOURCE.SAMPLE, now) : null
  return { missing, level }
}

export const isSilent = (test: LevelTestDto): boolean =>
  test.wordless * 2 >= test.answers || (test.kind === LEVEL_TEST_TYPE.MINI && Boolean(test.hasSilentPart))

/** The learner gets back a paid test that did not count (AC32). */
const giveBack = (path: PathState): PathState => ({
  ...path,
  activeTestId: null,
  activeTestPaid: false,
  paidTryLeft: path.paidTryLeft || path.activeTestPaid
})

const closeTest = (path: PathState, test: LevelTestDto, outcome: TestOutcome, at: Date): PathState => ({
  ...(outcome === TEST_OUTCOME.COUNTED ? { ...path, activeTestId: null, activeTestPaid: false } : giveBack(path)),
  lastTest: { id: test.id, kind: test.kind, outcome, at },
  silentTests: path.silentTests + (outcome === TEST_OUTCOME.SILENT ? 1 : 0),
  placementDone: path.placementDone || (outcome === TEST_OUTCOME.COUNTED && test.kind === LEVEL_TEST_TYPE.PLACEMENT)
})

type Settled = { path: PathState; level: Level | null; reward: MilestoneReward | null }

const grownMost = (before: Level, after: Level): Criterion | null => {
  const gains = CRITERIA.flatMap((criterion) => {
    const [from, to] = [before[criterion], after[criterion]]
    return from === null || to === null ? [] : [{ criterion, gain: to - from }]
  })
  const [best] = gains.sort((a, b) => b.gain - a.gain)
  return best && best.gain > 0 ? best.criterion : null
}

const passMilestone = (path: PathState, before: Level, level: Level, testId: string): Settled => {
  const { rewardedBands, current } = path
  const isReached = (band: number) => band > before.overall && band <= level.overall
  const reached = bandsBetween(before.overall, level.overall)
  const points = Math.min(
    REWARD_POINTS.MILESTONE_TEST_MAX,
    REWARD_POINTS.MILESTONE * reached.filter((band) => !rewardedBands.includes(band)).length
  )
  const day = vietnamDate(level.at)
  const news: PathNews = {
    key: testId,
    type: NEWS_TYPE.MILESTONE_PASSED,
    points,
    at: level.at,
    passed: {
      from: before.overall,
      to: level.overall,
      weeks: Math.max(1, Math.round(daysBetween(current?.startedAt ?? day, day) / DAYS_PER_WEEK)),
      sessions: current?.sessionsDone ?? 0,
      criterion: grownMost(before, level)
    }
  }
  return {
    level,
    reward: points > 0 ? { testId, band: level.overall, points } : null,
    path: {
      ...path,
      milestones: path.milestones.map((milestone) =>
        !milestone.passedAt && isReached(milestone.band) ? { ...milestone, passedAt: level.at } : milestone
      ),
      rewardedBands: [...new Set([...rewardedBands, ...reached])],
      news: addNews(path.news, news)
    }
  }
}

/** A lower result never takes the learner down: the milestone goes on (AC28). */
const settleMilestone = (path: PathState, level: Level, testId: string, stepNumber: number | null): Settled => {
  if (path.level && level.overall > path.level.overall) return passMilestone(path, path.level, level, testId)
  const current = path.current && { ...path.current, triedInStep: stepNumber }
  return { path: { ...path, current }, level: null, reward: null }
}

const withMeasured = (path: PathState, { overall }: Level): PathState => ({
  ...path,
  measuredBand: Math.max(path.measuredBand ?? BAND.MIN, overall)
})

/**
 * A milestone test is also the test of the running stage, when that stage has begun (AC31). Else a test right after a
 * Mini test would take the Mini test of the next stage away.
 */
const takeAsStageTest = (step: PathStep | null, testId: string): PathStep | null => {
  if (!step || step.sessionsDone === 0 || step.testDoneBy || !hasMiniTest(step)) return step
  return { ...step, testDoneBy: testId, miniTestId: null }
}

/** Reads the open test. `level` is set when the test has measured a new one. */
export const settleTest = (path: PathState, test: LevelTestDto | null, now: Date): Settled => {
  const nothing = { level: null, reward: null }
  if (!path.activeTestId) return { path, ...nothing }
  if (!test || test.isExpired) return { path: giveBack(path), ...nothing }

  const at = test.finishedAt ?? now
  if (test.status === MOCK_TEST_STATUS.FAILED) {
    return { path: closeTest(path, test, TEST_OUTCOME.FAILED, now), ...nothing }
  }
  if (test.status !== MOCK_TEST_STATUS.COMPLETED || !test.result) return { path, ...nothing }
  if (isSilent(test) && path.silentTests < SILENT_TESTS_MAX) {
    return { path: closeTest(path, test, TEST_OUTCOME.SILENT, at), ...nothing }
  }

  const closed = closeTest(path, test, TEST_OUTCOME.COUNTED, at)
  if (test.kind === LEVEL_TEST_TYPE.MILESTONE) {
    const level = measuredLevel(test.result, LEVEL_SOURCE.MILESTONE, at)
    const step = takeAsStageTest(path.step, test.id)
    // When this test itself closes the last stop (MINI_TEST) of the running stage on this sync, count it in the next stage
    const isEndingStageNow =
      step !== null && step.testDoneBy === test.id && step.sessionsPlanned - step.sessionsDone <= 1
    const stepNumber = step ? step.number + (isEndingStageNow ? 1 : 0) : null
    const tested = { ...withMeasured(closed, level), lastTestStep: stepNumber }
    return settleMilestone({ ...tested, step }, level, test.id, stepNumber)
  }
  const level = measuredLevel(test.result, LEVEL_SOURCE.PLACEMENT, at)
  return { path: withMeasured(closed, level), level, reward: null }
}

type OfferInput = { path: PathState; stageScores: StageScore[]; today: string }

type TestOffer = { kind: LevelTestKind; isPaid: boolean }

/** The test the learner can start now, next to the one of the stage. A placement has no use after another test. */
export const testToOffer = ({ path, stageScores, today }: OfferInput): TestOffer | null => {
  const milestone = milestoneOffer(path, stageScores, today)
  if (milestone) return { kind: LEVEL_TEST_TYPE.MILESTONE, ...milestone }
  const canPlace = !path.placementDone && path.measuredBand === null && path.silentTests < SILENT_TESTS_MAX
  return canPlace ? { kind: LEVEL_TEST_TYPE.PLACEMENT, isPaid: false } : null
}

export const offerPrice = ({ isPaid }: TestOffer, { paidTryLeft }: PathState, { fullTest }: PathPrices): number =>
  isPaid && !paidTryLeft ? fullTest : 0

export const testStateOf = ({ status }: LevelTestDto): TestState => {
  if (status === MOCK_TEST_STATUS.PROCESSING) return TEST_STATE.SCORING
  return status === MOCK_TEST_STATUS.RETRY ? TEST_STATE.RETRY : TEST_STATE.IN_PROGRESS
}

export const isCompleted = (test: LevelTestDto): boolean =>
  test.status === MOCK_TEST_STATUS.COMPLETED && !isSilent(test)

/** The Mini test of the stage: not started, open, or without enough words to count (AC54). */
export const miniTestState = (test: LevelTestDto | null): TestState => {
  if (!test) return TEST_STATE.AVAILABLE
  return test.status === MOCK_TEST_STATUS.COMPLETED ? TEST_STATE.SILENT : testStateOf(test)
}
