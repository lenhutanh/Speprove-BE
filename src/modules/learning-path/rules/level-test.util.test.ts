import { describe, expect, it } from 'vitest'
import type { LevelTestDto } from '~/modules/practice/public'
import { enteredLevel, rangeOf, readSample, settleTest, testToOffer } from './level-test.util'
import { answer, NOW, pathOf } from '../../../../tests/support/learning-path'

const TEST_ID = 'a'.repeat(24)
const result = {
  overall: 5.5,
  average: 5.31,
  fluency: 5,
  pronunciation: 5.5,
  lexical: 5.5,
  grammar: 5,
  confidence: 0.8,
  estimated: false,
  byPart: []
}
const test = (overrides: Partial<LevelTestDto> = {}): LevelTestDto => ({
  id: TEST_ID,
  kind: 'placement',
  status: 'COMPLETED',
  result,
  answers: 6,
  wordless: 0,
  finishedAt: NOW,
  ...overrides
})
const waiting = pathOf({ activeTestId: TEST_ID })

describe('placement test', () => {
  it('[AC7, AC12] a completed one gives the level and cannot be taken again', () => {
    const { path, level } = settleTest(waiting, test(), NOW)
    expect(level).toMatchObject({ overall: 5.5, average: 5.31, fluency: 5, source: 'PLACEMENT', at: NOW })
    expect(path).toMatchObject({ activeTestId: null, placementDone: true, lastTest: { outcome: 'COUNTED' } })
    expect(testToOffer(path)).toBeNull()
  })

  it('[AC10] with half of the answers silent does not count, up to 3 times', () => {
    const silent = settleTest(waiting, test({ wordless: 3 }), NOW)
    expect(silent.level).toBeNull()
    expect(silent.path).toMatchObject({ silentTests: 1, placementDone: false, lastTest: { outcome: 'SILENT' } })
    expect(testToOffer(silent.path)).toBe('placement')
    expect(testToOffer({ ...silent.path, silentTests: 3 })).toBeNull()
    expect(settleTest(waiting, test({ wordless: 2 }), NOW).level).not.toBeNull()
  })

  it('[AC9] a failed one can be taken again without a limit', () => {
    const { path, level } = settleTest(waiting, test({ status: 'FAILED', result: null }), NOW)
    expect(level).toBeNull()
    expect(path).toMatchObject({ activeTestId: null, silentTests: 0, lastTest: { outcome: 'FAILED' } })
    expect(testToOffer(path)).toBe('placement')
  })

  it('waits while the test is open or being scored', () => {
    for (const status of ['NOT_STARTED', 'IN_PROGRESS', 'PROCESSING'] as const) {
      expect(settleTest(waiting, test({ status, result: null }), NOW)).toEqual({ path: waiting, level: null })
    }
  })

  it('[AC7] stays possible for a learner who entered a band', () => {
    expect(testToOffer(pathOf({ phase: 'ACTIVE', level: enteredLevel(5, NOW) }))).toBe('placement')
  })
})

describe('level sample', () => {
  const sample = () => [answer(1, 5), answer(1, 5), answer(1, 5), answer(2, 6), answer(3, 6)]

  it('[AC37] is complete with 3 Part 1 answers, 1 cue card and 1 Part 3 answer', () => {
    const { missing, level } = readSample(sample(), NOW)
    expect(missing).toEqual([])
    expect(level).toMatchObject({ source: 'SAMPLE', overall: 5.5 })
    expect(level?.average).toBeCloseTo(17 / 3, 5)
  })

  it('[AC10, AC37] does not count silent answers or more than it needs', () => {
    const answers = [...sample().slice(0, 4), answer(1, 9), answer(3, 1, { isWordless: true })]
    expect(readSample(answers, NOW)).toEqual({ missing: [3], level: null })
  })
})

describe('range of a level', () => {
  it.each([
    [5.31, 5, 5.5],
    [5.5, 5.5, 6],
    [9, 8.5, 9]
  ])('[AC11] %s is shown as %s to %s', (average, from, to) => {
    expect(rangeOf(average)).toEqual({ from, to })
  })
})
