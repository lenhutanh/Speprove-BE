import { describe, expect, it } from 'vitest'
import type { ScoredAnswerDto } from '~/modules/practice/public'
import { answer } from '../../../../tests/support/learning-path'
import { listLongestAgo, listToReview, lowestCriterionOf, pickForReview } from './review.util'

const START = new Date('2026-12-01T09:00:00+07:00')
const at = (day: number, time = '10:00') => ({
  submittedAt: new Date(`2026-12-${String(day).padStart(2, '0')}T${time}:00+07:00`)
})
const dateOf = (day: number) => `2026-12-${String(day).padStart(2, '0')}`

/** A question that was spoken on these days, the newest answer first. */
const spokenOn = (days: number[], bands: Parameters<typeof answer>[1] = 5): ScoredAnswerDto[] => {
  const questionId = `question-${days.join('-')}-${JSON.stringify(bands)}`
  return [...days].reverse().map((day) => answer(1, bands, { questionId, ...at(day) }))
}
const review = (questions: ScoredAnswerDto[][], today: number, band = 5.5) =>
  listToReview(
    { latest: questions.map(([newest]) => newest), spoken: questions.flat(), band, since: START },
    dateOf(today)
  )

describe('questions to review', () => {
  it.each([
    ['one day', [2], 3],
    ['two days', [2, 4], 7],
    ['three days', [2, 4, 8], 15],
    ['four days', [2, 4, 8, 15], 22]
  ])('[AC52] a question that was spoken on %s is due after 1, 3 or 7 days', (_, days, due) => {
    const question = spokenOn(days)
    expect(review([question], due - 1)).toEqual([])
    expect(review([question], due)).toEqual([question[0]])
    expect(review([question], due + 5)).toEqual([question[0]])
  })

  it('[AC52] several answers on one day count as one day', () => {
    const [first] = spokenOn([5])
    const again = { ...answer(1, 5, at(5, '20:00')), questionId: first.questionId }
    expect(review([[again, first]], 6)).toEqual([again])
  })

  it('[AC52] the one that is overdue for longest comes first, then the lower score', () => {
    const [longest, low, high, repeated] = [
      spokenOn([5], 5),
      spokenOn([8], 4),
      spokenOn([8], 5),
      // The lowest score, but it was repeated yesterday
      spokenOn([2, 8], 3)
    ]
    expect(review([high, repeated, low, longest], 11)).toEqual([longest[0], low[0], high[0], repeated[0]])
  })

  it('[AC52] leaves out what reached the band, has no score, or belongs to an earlier stage', () => {
    const reached = [answer(1, 5.5, at(9)), answer(1, 4, at(5))]
    reached[1].questionId = reached[0].questionId
    const unscored = spokenOn([5], { overall: null })
    const earlier = [answer(1, 3, { submittedAt: new Date(START.getTime() - 1) })]
    expect(review([reached, unscored, earlier], 20)).toEqual([])
  })

  it('[AC53] without a weak one, a review session takes the questions of the stage not spoken for longest', () => {
    const [older, newer, today] = [spokenOn([3], 6)[0], spokenOn([5], 7)[0], spokenOn([9], 6)[0]]
    const earlier = answer(1, 6, { submittedAt: new Date(START.getTime() - 1) })
    expect(listLongestAgo([today, newer, older, earlier], START, dateOf(9))).toEqual([older, newer])
  })

  it('[AC53] a review session takes 3 questions without a cue card, or 4 with one at most', () => {
    const list = [2, 2, 1, 3, 1, 1].map((part) => answer(part, 5))
    const partsAt = (pace: 'LIGHT' | 'NORMAL' | 'FAST') => pickForReview(list, pace).map((item) => item.part)
    expect(partsAt('LIGHT')).toEqual([1, 3, 1])
    expect(partsAt('NORMAL')).toEqual([2, 1, 3, 1])
    expect(partsAt('FAST')).toEqual([2, 1, 3, 1])
    expect(pickForReview(list.slice(0, 2), 'NORMAL')).toHaveLength(1)
  })

  it('names the lowest criterion of an answer', () => {
    expect(lowestCriterionOf(answer(1, { overall: 6, grammar: 4 }))).toBe('grammar')
  })
})
