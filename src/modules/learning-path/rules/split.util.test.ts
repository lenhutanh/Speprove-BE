import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { PartKind } from '~/modules/content/public'
import { DEFAULT_STAGE_NEEDS } from '~/modules/content/public'
import type { PartCounts, PartScores } from '../learning-path.type'
import type { Pace, SessionKind } from '../learning-path.constants'
import { planStage } from './plan.util'
import { orderParts, splitSessions } from './split.util'
import { stageNeeds } from './theme.util'

const SCHEDULES = readFileSync('docs/specs/learning-path-v2/schedules.md', 'utf8')
const SHORT: Record<string, SessionKind> = {
  P1: 'PART_1',
  P2: 'PART_2',
  P3: 'PART_3',
  Review: 'REVIEW',
  Mini: 'MINI_TEST'
}
const PACE_OF: Record<string, Pace> = { 15: 'LIGHT', 30: 'NORMAL', 45: 'FAST' }
const PACES = Object.values(PACE_OF)

const rowsOf = (title: string): string[][] => {
  const section = SCHEDULES.split('\n## ').find((item) => item.startsWith(title))!
  const lines = section.split('\n').filter((line) => /^\| \d/.test(line))
  return lines.map((line) => line.split('|').map((cell) => cell.trim()))
}
const kindsOfPlan = (plan: string) => plan.split(' ').map((item) => SHORT[item])
const text = (counts: PartCounts) => [counts[1], counts[2], counts[3]].join('/')

/** The gap is 1.0, and the third part is between the weakest and the strongest. */
const scoresOf = (weakest: number, strongest: number): PartScores => ({
  ...{ 1: 6.5, 2: 6.5, 3: 6.5 },
  [strongest]: 7,
  [weakest]: 6
})

describe('split of a stage', () => {
  it.each([
    ['Below 5.0', [4, 4.5]],
    ['From 5.0', [5, 6, 6.5, 7, 8.5]]
  ])('[AC7, AC8, AC12, AC13] gives every plan of the spec: %s', (title, bands) => {
    const rows = rowsOf(title)
    expect(rows).toHaveLength(3)
    for (const [, minutes, split, plan, questions] of rows) {
      const pace = PACE_OF[minutes]
      for (const band of bands) {
        const { counts, weakPart } = splitSessions({ pace, band, scores: { 1: 6, 2: 6, 3: 6 } })
        const kinds = planStage(counts)
        const needs = stageNeeds(kinds, pace, band)
        expect(text(counts), `${minutes} minutes, band ${band}`).toBe(split)
        expect(weakPart).toBeNull()
        expect(kinds).toEqual(kindsOfPlan(plan))
        expect([needs.part1, needs.cueCards, needs.part3].join('/')).toBe(questions)
      }
    }
  })

  it('[AC9] moves one session to the weak part from band 5.0 (gap >= 1.0) and from band 7.0 (gap >= 0.5)', () => {
    const rows = rowsOf('From 5.0, one session moved')
    expect(rows).toHaveLength(12)
    for (const [, minutes, weakest, strongest, split, plan] of rows) {
      const [weak, strong] = [weakest, strongest].map((part) => Number(part.replace('Part ', '')))
      for (const item of minutes.split(', ')) {
        const input = { pace: PACE_OF[item], scores: scoresOf(weak, strong) }
        for (const band of [5, 6.5, 7, 8.5]) {
          const { counts, weakPart } = splitSessions({ ...input, band })
          expect(text(counts), `${item} minutes, ${weakest} weak, ${strongest} strong, band ${band}`).toBe(split)
          expect(weakPart).toBe(weak)
          expect(planStage(counts)).toEqual(kindsOfPlan(plan))
        }
        expect(splitSessions({ ...input, band: 4.5 }).weakPart).toBeNull()
      }
    }
  })

  it('[AC9] needs a gap of 1.0 at 5.0-6.5 and 0.5 from 7.0, and prefers Part 2, then Part 3 on a tie', () => {
    const weakPart = (scores: PartScores, band = 7) => splitSessions({ pace: 'NORMAL', band, scores }).weakPart
    expect(weakPart({ 1: 6, 2: 5.6, 3: 6 }, 7)).toBeNull()
    expect(weakPart({ 1: 6, 2: 5.5, 3: 6 }, 7)).toBe(2)
    expect(weakPart({ 1: 6, 2: 5.1, 3: 6 }, 5.5)).toBeNull()
    expect(weakPart({ 1: 6, 2: 5.0, 3: 6 }, 5.5)).toBe(2)
    expect(weakPart({ 1: 6, 2: 5.5, 3: 6 }, 6.5)).toBeNull()
    expect(weakPart({ 1: 6, 2: 5.0, 3: 6 }, 6.5)).toBe(2)
    expect(weakPart({ 1: 5, 2: 5, 3: 6 }, 7)).toBe(2)
    expect(weakPart({ 1: 5, 2: 6, 3: 5 }, 7)).toBe(3)
    // 6.1 - 5.6 is a little less than 0.5 for the computer
    expect(weakPart({ 1: 6.1, 2: 5.6, 3: 6 }, 7)).toBe(2)
  })

  it('[AC9] takes the session from Part 1, then Part 3, when two parts are the strongest', () => {
    const split = (scores: PartScores) => text(splitSessions({ pace: 'NORMAL', band: 7, scores }).counts)
    expect(split({ 1: 7, 2: 6, 3: 7 })).toBe('1/4/2')
    expect(split({ 1: 6, 2: 7, 3: 7 })).toBe('3/3/1')
  })

  it('[AC9, AC11] moves one session whatever the gap, and none without a score of each part', () => {
    const split = (scores: PartScores | null) => text(splitSessions({ pace: 'NORMAL', band: 7, scores }).counts)
    expect(split({ 1: 9, 2: 4, 3: 7 })).toBe('1/4/2')
    expect(split(null)).toBe('2/3/2')
    expect(split({ 1: 9, 2: 4, 3: null })).toBe('2/3/2')
  })

  it('[AC13] never puts a Part 3 session before the first Part 2 session', () => {
    expect(orderParts({ 1: 1, 2: 1, 3: 3 })).toEqual([1, 2, 3, 3, 3])
    expect(orderParts({ 1: 0, 2: 1, 3: 1 })).toEqual([2, 3])
    const weakest: PartKind[] = [1, 2, 3]
    for (const pace of PACES) {
      for (const weak of weakest) {
        const order = orderParts(splitSessions({ pace, band: 7, scores: scoresOf(weak, (weak % 3) + 1) }).counts)
        expect(order[0]).toBe(1)
        expect(order.indexOf(3)).toBeGreaterThan(order.indexOf(2))
      }
    }
  })

  it('[AC3] the default stage of the administrator pages has the size of a real one', () => {
    const { counts } = splitSessions({ pace: 'NORMAL', band: 5.5, scores: null })
    expect(stageNeeds(planStage(counts), 'NORMAL', 5.5)).toEqual(DEFAULT_STAGE_NEEDS)
  })
})
