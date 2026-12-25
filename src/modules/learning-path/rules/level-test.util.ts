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
  TestOutcome
} from '../learning-path.constants'
import type { Level, MilestoneReward, PathNews, PathState } from '../learning-path.type'
import { daysBetween } from './day.util'
import { bandsBetween, isMilestoneTestOpen } from './milestone.util'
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

export const isSilent = (test: LevelTestDto): boolean => test.wordless * 2 >= test.answers

const closeTest = (path: PathState, test: LevelTestDto, outcome: TestOutcome, at: Date): PathState => ({
  ...path,
  activeTestId: null,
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
  const isRewarded = reached.some((band) => !rewardedBands.includes(band))
  const day = vietnamDate(level.at)
  const news: PathNews = {
    key: testId,
    type: NEWS_TYPE.MILESTONE_PASSED,
    points: isRewarded ? REWARD_POINTS.MILESTONE : 0,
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
    reward: isRewarded ? { testId, band: level.overall } : null,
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

/** A lower result never takes the learner down: the milestone goes on, and the next stage brings a new test. */
const settleMilestone = (path: PathState, level: Level, testId: string): Settled => {
  if (path.level && level.overall > path.level.overall) return passMilestone(path, path.level, level, testId)
  const current = path.current && { ...path.current, triedInStep: path.step?.number ?? null }
  return { path: { ...path, current }, level: null, reward: null }
}

/** Reads the open test. `level` is set when the test has measured a new one. */
export const settleTest = (path: PathState, test: LevelTestDto | null, now: Date): Settled => {
  const nothing = { level: null, reward: null }
  if (!path.activeTestId) return { path, ...nothing }
  if (!test) return { path: { ...path, activeTestId: null }, ...nothing }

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
    const tested = { ...closed, lastTestStep: path.step?.number ?? null }
    return settleMilestone(tested, measuredLevel(test.result, LEVEL_SOURCE.MILESTONE, at), test.id)
  }
  return { path: closed, level: measuredLevel(test.result, LEVEL_SOURCE.PLACEMENT, at), reward: null }
}

type OfferInput = { path: PathState; latest: ScoredAnswerDto[]; today: string }

/** The free test the learner can start now. */
export const testToOffer = ({ path, latest, today }: OfferInput): LevelTestKind | null => {
  if (isMilestoneTestOpen(path, latest, today)) return LEVEL_TEST_TYPE.MILESTONE
  const canPlace =
    !path.placementDone && path.level?.source !== LEVEL_SOURCE.MILESTONE && path.silentTests < SILENT_TESTS_MAX
  return canPlace ? LEVEL_TEST_TYPE.PLACEMENT : null
}
