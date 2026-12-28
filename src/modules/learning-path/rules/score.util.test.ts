import { describe, expect, it } from 'vitest'
import type { PartKind } from '~/modules/content/public'
import { answer } from '../../../../tests/support/learning-path'
import {
  criteriaByPart,
  criterionScores,
  mostGrown,
  partScores,
  practiceAnswers,
  practiceAverage,
  stageScoreOf,
  stageScores,
  weakestCriterion
} from './score.util'

const START = new Date('2026-12-21T09:00:00+07:00')
const on = (day: number) => ({ submittedAt: new Date(`2026-12-${day}T10:00:00+07:00`) })
const scoresOf = (...answers: Parameters<typeof criteriaByPart>[0]) => criteriaByPart(answers)

describe('scores of a stage', () => {
  it('[AC10] practice takes the questions of the stage, and older ones for a part with fewer than two', () => {
    const newest = [
      answer(1, 6, on(24)),
      answer(1, 5, on(23)),
      answer(2, 6, on(22)),
      answer(1, 4, on(10)),
      answer(2, 5, on(9)),
      answer(2, 4, on(8)),
      answer(3, 5, on(7))
    ]
    const picked = practiceAnswers(newest, START)
    expect(picked.map(({ part, summary }) => [part, summary.overall])).toEqual([
      [1, 6],
      [1, 5],
      [2, 6],
      [2, 5],
      [3, 5]
    ])
  })

  it('[AC10] counts practice for 70% and the test for 30%, and only what exists', () => {
    const practice = scoresOf(answer(1, 6), answer(2, 5))
    const test = scoresOf(answer(1, 5), answer(3, 7))
    const scores = partScores(stageScores(practice, test))
    expect(scores[1]).toBeCloseTo(5.7)
    expect(scores[2]).toBe(5)
    expect(scores[3]).toBe(7)
    expect(partScores(stageScores(practice, null))).toEqual({ 1: 6, 2: 5, 3: null })
  })

  it('[AC10] one answer of the test that is a band too low moves a part by 0.3 at most', () => {
    const practice = scoresOf(answer(2, 6))
    const change = 6 - partScores(stageScores(practice, scoresOf(answer(2, 5))))[2]!
    expect(change).toBeCloseTo(0.3)
  })

  it('a criterion score gives each part the same weight, however many questions it has', () => {
    const scores = scoresOf(
      answer(1, { grammar: 4 }),
      answer(2, { grammar: 7 }),
      answer(2, { grammar: 7 }),
      answer(3, { grammar: 7 })
    )
    expect(criterionScores(scores).grammar).toBe(6)
    expect(weakestCriterion(criterionScores(scoresOf(answer(1, { lexical: 4 }), answer(3, 6))))).toBe('lexical')
    expect(weakestCriterion(criterionScores(scoresOf()))).toBeNull()
  })

  it('[AC25] names the criterion that grew most, and none when nothing grew', () => {
    const before = criterionScores(scoresOf(answer(1, 5)))
    expect(mostGrown(before, criterionScores(scoresOf(answer(1, { fluency: 5.5, lexical: 7 }))))).toBe('lexical')
    expect(mostGrown(before, criterionScores(scoresOf(answer(1, 5))))).toBeNull()
  })

  it.each([
    ['70% practice and 30% test', [6, 5], [6, 5], [6, 5], 5.7],
    ['a full band', [6, 6], [6, 6], [6, 6], 6],
    ['never rounded up', [6, 6], [6, 6], [5.9, 5.8], 5.9],
    ['a part without an answer in the test', [6, null], [6, 6], [6, 6], 6]
  ])('[AC27] the score of a stage is the average of its parts: %s', (_, one, two, three, score) => {
    const parts = [one, two, three].map(([practice, test], index) => ({
      part: (index + 1) as PartKind,
      practice,
      test
    }))
    expect(stageScoreOf({ parts })).toBe(score)
  })

  it('[AC27] a stage in which a part has no score at all has none', () => {
    const parts = [1, 2, 3].map((part) => ({ part: part as PartKind, practice: part === 3 ? null : 6, test: null }))
    expect(stageScoreOf({ parts })).toBeNull()
  })

  it('[AC36] the practice average gives each part the same weight and is never rounded up', () => {
    expect(practiceAverage([answer(1, 5, on(22)), answer(1, 5, on(22)), answer(2, 6, on(22))], START)).toBe(5.5)
    expect(practiceAverage([answer(1, 5, on(22)), answer(2, 5, on(22)), answer(3, 5.5, on(22))], START)).toBe(5.1)
    expect(practiceAverage([answer(1, 5, on(10))], START)).toBeNull()
  })
})
