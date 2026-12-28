import { describe, expect, it } from 'vitest'
import type { PartCounts } from '../learning-path.type'
import { hasNewQuestions, planStage } from './plan.util'

const reviewsOf = (counts: PartCounts): number[] => {
  let learned = 0
  return planStage(counts).flatMap((kind) => {
    if (hasNewQuestions(kind)) learned++
    return kind === 'REVIEW' ? [learned] : []
  })
}

describe('plan of a stage', () => {
  it('[AC7] has one review for four learning sessions, spread evenly, the last one before the Mini test', () => {
    expect(reviewsOf({ 1: 3, 2: 2, 3: 1 })).toEqual([3, 6])
    expect(reviewsOf({ 1: 2, 2: 3, 3: 2 })).toEqual([3, 7])
    expect(reviewsOf({ 1: 3, 2: 3, 3: 3 })).toEqual([4, 9])
    expect(reviewsOf({ 1: 6, 2: 2, 3: 2 })).toEqual([3, 6, 10])
  })

  it('[AC7] has at least one review, and always ends with the Mini test', () => {
    expect(planStage({ 1: 1, 2: 0, 3: 0 })).toEqual(['PART_1', 'REVIEW', 'MINI_TEST'])
    expect(planStage({ 1: 2, 2: 3, 3: 2 }).slice(-2)).toEqual(['REVIEW', 'MINI_TEST'])
  })
})
