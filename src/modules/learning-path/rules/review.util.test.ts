import { describe, expect, it } from 'vitest'
import { answer, NOW, session, task, TODAY, week } from '../../../../tests/support/learning-path'
import { listToReview, lowestCriterionOf, pickForReview, repeatOfToday, suggestRepeat } from './review.util'

const on = (day: string) => ({ submittedAt: new Date(`${day}T10:00:00+07:00`) })

describe('questions to review', () => {
  it('[AC52] lists scores below the band, lowest first, then the oldest, and none of today', () => {
    const low = answer(1, 4.5, on('2026-12-18'))
    const older = answer(3, 5, on('2026-12-10'))
    const newer = answer(1, 5, on('2026-12-19'))
    const reached = answer(1, 5.5, on('2026-12-01'))
    const today = answer(1, 4, on(TODAY))
    const unscored = answer(1, { overall: null }, on('2026-12-01'))
    expect(listToReview([today, newer, low, older, reached, unscored], 5.5, TODAY)).toEqual([low, older, newer])
  })

  it('[AC53] a review session takes 3 questions without a cue card, or 4 with one at most', () => {
    const list = [2, 2, 1, 3, 1, 1].map((part) => answer(part, 5))
    const partsAt = (pace: 'LIGHT' | 'NORMAL' | 'FAST') => pickForReview(list, pace).map((item) => item.part)
    expect(partsAt('LIGHT')).toEqual([1, 3, 1])
    expect(partsAt('NORMAL')).toEqual([2, 1, 3, 1])
    expect(partsAt('FAST')).toEqual([2, 1, 3, 1])
    expect(pickForReview(list.slice(0, 2), 'NORMAL')).toHaveLength(1)
  })

  it('[AC16] suggests the question that is lowest in the weak criterion', () => {
    const [grammar, overall] = [answer(1, { overall: 6, grammar: 4 }), answer(1, { overall: 5, grammar: 5 })]
    expect(suggestRepeat([overall, grammar], 'grammar')).toBe(grammar)
    expect(suggestRepeat([overall, grammar], null)).toBe(overall)
    expect(suggestRepeat([], 'grammar')).toBeNull()
    expect(lowestCriterionOf(grammar)).toBe('grammar')
  })
})

describe('question to repeat after a session', () => {
  const answers = [answer(1, 5), answer(1, 4.5)]
  const tasks = answers.map(({ id, questionId }) => task({ questionId, attemptId: id, doneAt: NOW }))
  const focus = { part: null, criterion: null }
  const done = (kind: 'PART_1' | 'REVIEW' = 'PART_1') => week([session(TODAY, tasks, { kind, doneAt: NOW })])

  it('[AC16] is the lowest one of the last session of today', () => {
    expect(repeatOfToday(done(), answers, focus, TODAY)).toBe(answers[1])
    expect(repeatOfToday(done(), answers, focus, '2026-12-22')).toBeNull()
    expect(repeatOfToday(done('REVIEW'), answers, focus, TODAY)).toBeNull()
    expect(repeatOfToday(null, answers, focus, TODAY)).toBeNull()
  })

  it('[AC16] is not asked again once a question was repeated', () => {
    const again = answer(1, 5, { questionId: answers[1].questionId })
    expect(repeatOfToday(done(), [again, answers[0]], focus, TODAY)).toBeNull()
  })
})
