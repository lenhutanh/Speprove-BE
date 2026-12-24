import {
  aggregateResult,
  LEVEL_TEST_TYPE,
  LevelTestDto,
  LevelTestKind,
  MOCK_TEST_STATUS,
  MockTestResultDto,
  ScoredAnswerDto
} from '~/modules/practice/public'
import {
  BAND,
  LEVEL_SOURCE,
  LevelSource,
  SILENT_TESTS_MAX,
  TEST_OUTCOME,
  TestOutcome
} from '../learning-path.constants'
import type { Level, PathState } from '../learning-path.type'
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

const isSilent = (test: LevelTestDto): boolean => test.wordless * 2 >= test.answers

const closeTest = (path: PathState, test: LevelTestDto, outcome: TestOutcome, at: Date): PathState => ({
  ...path,
  activeTestId: null,
  lastTest: { id: test.id, kind: test.kind, outcome, at },
  silentTests: path.silentTests + (outcome === TEST_OUTCOME.SILENT ? 1 : 0),
  placementDone: path.placementDone || (outcome === TEST_OUTCOME.COUNTED && test.kind === LEVEL_TEST_TYPE.PLACEMENT)
})

/** Reads the open test. `level` is set when a placement test has measured one. */
export const settleTest = (
  path: PathState,
  test: LevelTestDto | null,
  now: Date
): { path: PathState; level: Level | null } => {
  if (!path.activeTestId) return { path, level: null }
  if (!test) return { path: { ...path, activeTestId: null }, level: null }

  const at = test.finishedAt ?? now
  if (test.status === MOCK_TEST_STATUS.FAILED) {
    return { path: closeTest(path, test, TEST_OUTCOME.FAILED, now), level: null }
  }
  if (test.status !== MOCK_TEST_STATUS.COMPLETED || !test.result) return { path, level: null }
  if (isSilent(test)) return { path: closeTest(path, test, TEST_OUTCOME.SILENT, at), level: null }
  return {
    path: closeTest(path, test, TEST_OUTCOME.COUNTED, at),
    level: measuredLevel(test.result, LEVEL_SOURCE.PLACEMENT, at)
  }
}

/** The free test the learner can start now. */
export const testToOffer = (path: PathState): LevelTestKind | null => {
  const canPlace =
    !path.placementDone && path.level?.source !== LEVEL_SOURCE.MILESTONE && path.silentTests < SILENT_TESTS_MAX
  return canPlace ? LEVEL_TEST_TYPE.PLACEMENT : null
}
