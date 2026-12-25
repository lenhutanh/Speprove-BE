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
const DAYS = [3, 4, 5, 6, 7]
const PACES: Pace[] = ['LIGHT', 'NORMAL', 'FAST']
const BANDS = Array.from({ length: 9 }, (_, index) => 4 + index * 0.5)

/** A weak part is 1.0 below the others, and Part 3 is the strongest when Part 1 is weak, else Part 1. */
const weakScores = (weak: PartKind | null): PartScores => {
  if (!weak) return { 1: 6, 2: 6, 3: 6 }
  const strongest = weak === 1 ? 3 : 1
  return { 1: 5.5, 2: 5.5, 3: 5.5, [strongest]: 6, [weak]: 5 }
}

const sections = SCHEDULES.split('\n## ')
  .slice(1)
  .map((section) => {
    const [title, ...lines] = section.split('\n')
    const rows = lines
      .filter((line) => /^\| \d/.test(line))
      .map((line) => {
        const cells = line.split('|').map((cell) => cell.trim())
        return {
          days: Number(cells[1]),
          split: cells[2],
          plan: `${cells[3]} ${cells[4]}`,
          questions: cells.slice(5, 8)
        }
      })
    const band = title.startsWith('Foundation') ? 4.5 : title.startsWith('Full') ? 6.5 : 5.5
    const weak = (Number(/Part (\d) weak/.exec(title)?.[1]) || null) as PartKind | null
    return { title, band, weak, rows }
  })

const text = (counts: PartCounts) => [counts[1], counts[2], counts[3]].join('/')

describe('split of a stage', () => {
  it('[AC8, AC9, AC12, AC13] gives every schedule of the spec, at every pace', () => {
    expect(sections).toHaveLength(8)
    for (const { title, band, weak, rows } of sections) {
      expect(rows.map((row) => row.days)).toEqual(DAYS)
      for (const { days, split, plan, questions } of rows) {
        PACES.forEach((pace, index) => {
          const where = `${title}, ${days} days, ${pace}`
          const input = { studyDays: days, pace, band, scores: weakScores(weak), isFirstStage: false }
          const { counts } = splitSessions(input)
          const [amount, , lightSplit] = /^([\d/]+) = \d+( \(split ([\d/]+)\))?/.exec(questions[index])!.slice(1)
          expect(text(counts), where).toBe(lightSplit ?? split)

          const kinds = planStage(counts, days)
          if (!lightSplit) expect(kinds, where).toEqual(plan.split(' ').map((item) => SHORT[item]))
          const needs = stageNeeds(kinds, pace, band)
          expect([needs.part1, needs.cueCards, needs.part3].join('/'), where).toBe(amount)
        })
      }
    }
  })

  it('[AC9] keeps every limit for all part scores from 4.0 to 8.0', () => {
    for (const studyDays of DAYS)
      for (const pace of PACES)
        for (const band of [4.5, 5, 6, 6.5, 8])
          for (const one of BANDS)
            for (const two of BANDS)
              for (const three of BANDS) {
                const scores = { 1: one, 2: two, 3: three }
                const { counts, weakPart } = splitSessions({ studyDays, pace, band, scores, isFirstStage: false })
                const total = counts[1] + counts[2] + counts[3]
                const isFine =
                  total === Math.min(studyDays * 2 - 1, 10) &&
                  Math.max(counts[1], counts[2], counts[3]) <= Math.ceil(total / 2) &&
                  counts[1] >= 1 &&
                  counts[2] >= (band < 5 ? 1 : 2) &&
                  (pace !== 'LIGHT' || counts[3] >= 1) &&
                  (band < 5 || counts[3] <= counts[2] + 1) &&
                  (weakPart === null || scores[weakPart] === Math.min(one, two, three))
                if (!isFine) expect.fail(JSON.stringify({ studyDays, pace, band, scores, counts, weakPart }))
              }
  })

  const fiveDays = { studyDays: 5, pace: 'NORMAL', isFirstStage: false } as const
  it('[AC9] moves nothing below half a band, and prefers Part 2, then Part 3 on a tie', () => {
    const weakPart = (scores: PartScores) => splitSessions({ ...fiveDays, band: 7, scores }).weakPart
    expect(weakPart({ 1: 6, 2: 5.6, 3: 6 })).toBeNull()
    expect(weakPart({ 1: 6, 2: 5.5, 3: 6 })).toBe(2)
    expect(weakPart({ 1: 5, 2: 5, 3: 6 })).toBe(2)
    expect(weakPart({ 1: 5, 2: 6, 3: 5 })).toBe(3)
    // 6.1 - 5.6 is a little less than 0.5 for the computer
    expect(weakPart({ 1: 6.1, 2: 5.6, 3: 6 })).toBe(2)
  })

  it('[AC8, AC11] moves at most one session in the first stage, and none without a score of each part', () => {
    const scores = { 1: 8, 2: 5, 3: 7 }
    const countsOf = (input: object) => text(splitSessions({ ...fiveDays, band: 7, scores, ...input }).counts)
    expect(countsOf({})).toBe('1/5/3')
    expect(countsOf({ isFirstStage: true })).toBe('2/4/3')
    expect(countsOf({ scores: null })).toBe('3/3/3')
    expect(countsOf({ scores: { ...scores, 3: null } })).toBe('3/3/3')
    expect(countsOf({ band: 4.5 })).toBe('5/2/2')
  })

  it('[AC13] never puts a separate Part 3 session before the first Part 2 session', () => {
    expect(orderParts({ 1: 1, 2: 1, 3: 3 })).toEqual([1, 2, 3, 3, 3])
    expect(orderParts({ 1: 0, 2: 1, 3: 1 })).toEqual([2, 3])
  })

  it('[AC3] the default stage of the administrator pages has the size of a real one', () => {
    const { counts } = splitSessions({ studyDays: 3, pace: 'NORMAL', band: 5.5, scores: null, isFirstStage: false })
    expect(stageNeeds(planStage(counts, 3), 'NORMAL', 5.5)).toEqual(DEFAULT_STAGE_NEEDS)
  })
})
