import { describe, expect, it } from 'vitest'
import { hasNewQuestions, planStage } from './plan.util'
import { splitSessions } from './split.util'

const planOf = (studyDays: number) =>
  planStage(
    splitSessions({ studyDays, pace: 'NORMAL', band: 5.5, scores: null, isFirstStage: false }).counts,
    studyDays
  )

describe('plan of a stage', () => {
  it('[AC7] has two weeks of sessions, ends with the Mini test, and reviews only with 6 or 7 days', () => {
    for (const days of [3, 4, 5, 6, 7]) {
      const plan = planOf(days)
      expect(plan).toHaveLength(days * 2)
      expect(plan.indexOf('MINI_TEST')).toBe(days * 2 - 1)
      const reviews = plan.flatMap((kind, index) => (kind === 'REVIEW' ? [index + 1] : []))
      expect(reviews).toEqual({ 6: [6], 7: [4, 7, 11] }[days] ?? [])
    }
  })

  it('[AC7] has at most 5 sessions with new questions in every week, wherever the week starts', () => {
    for (const days of [3, 4, 5, 6, 7]) {
      const stages = [...planOf(days), ...planOf(days), ...planOf(days)]
      for (let start = 0; start < days * 2; start++) {
        expect(stages.slice(start, start + days).filter(hasNewQuestions).length).toBeLessThanOrEqual(5)
      }
    }
  })
})
