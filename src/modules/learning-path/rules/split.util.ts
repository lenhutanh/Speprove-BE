import type { PartKind } from '~/modules/content/public'
import { MINUTES_PER_QUESTION, Pace, QUESTIONS_PER_SESSION } from '../learning-path.constants'
import type { PartCounts, PartScores } from '../learning-path.type'
import { rangeOfBand } from './difficulty.util'
import { PARTS, perPart } from './score.util'

// On a tie the first of the list wins
const WEAKEST_FIRST: readonly PartKind[] = [2, 3, 1]
const STRONGEST_FIRST: readonly PartKind[] = [1, 3, 2]
const ROUNDING = 1e-9

export const sessionSizeOf = (pace: Pace, band: number): Record<PartKind, number> => {
  const size = QUESTIONS_PER_SESSION[pace]
  return { ...size, 1: size[1] - rangeOfBand(band).part1Less }
}

/** As many sessions as the practice time of each part needs (AC7). */
const sessionsFor = (pace: Pace, band: number): PartCounts => {
  const { practiceMinutes } = rangeOfBand(band)
  const size = sessionSizeOf(pace, band)
  return perPart((part) => Math.ceil(practiceMinutes[part] / (size[part] * MINUTES_PER_QUESTION[part])))
}

/** Only for the rest of a stage from the first version of the path. */
export const equalSplit = (sessions: number): PartCounts => {
  const share = Math.floor(sessions / PARTS.length)
  const extra = sessions % PARTS.length
  return { 1: share + (extra > 1 ? 1 : 0), 2: share + (extra > 0 ? 1 : 0), 3: share }
}

const firstBy = (
  order: readonly PartKind[],
  scores: Record<PartKind, number>,
  isBetter: (a: number, b: number) => boolean
) => order.reduce((best, part) => (isBetter(scores[part], scores[best]) ? part : best), order[0])

/** Null when a part has no score yet: then nothing is known to be weak. */
const readGap = (scores: PartScores | null) => {
  if (!scores || PARTS.some((part) => scores[part] === null)) return null
  const known = scores as Record<PartKind, number>
  const weakest = firstBy(WEAKEST_FIRST, known, (a, b) => a < b - ROUNDING)
  const strongest = firstBy(STRONGEST_FIRST, known, (a, b) => a > b + ROUNDING)
  return { weakest, strongest, gap: known[strongest] - known[weakest] }
}

type SplitInput = { pace: Pace; band: number; scores: PartScores | null }

/** How many sessions each part gets, and the weak part when a session moved to it (AC7 to AC9, AC11). */
export const splitSessions = ({
  pace,
  band,
  scores
}: SplitInput): { counts: PartCounts; weakPart: PartKind | null } => {
  const counts = sessionsFor(pace, band)
  const { minGapToMove } = rangeOfBand(band)
  const found = minGapToMove !== null ? readGap(scores) : null
  if (minGapToMove === null || !found || found.gap < minGapToMove - ROUNDING) return { counts, weakPart: null }

  const { weakest, strongest } = found
  const takeFrom = (giver: PartKind): PartCounts => ({
    ...counts,
    [giver]: counts[giver] - 1,
    [weakest]: counts[weakest] + 1
  })
  const moved = takeFrom(strongest)
  // Part 3 goes on with a cue card, so it needs enough Part 2 sessions
  return { counts: moved[3] <= moved[2] + 1 ? moved : takeFrom(1), weakPart: weakest }
}

/** The parts of the sessions, alternating. Part 1 is first, and separate Part 3 comes after a Part 2 session (AC13). */
export const orderParts = (counts: PartCounts): PartKind[] => {
  const left = { ...counts }
  const order: PartKind[] = []
  while (PARTS.some((part) => left[part] > 0)) {
    const possible = PARTS.filter((part) => left[part] > 0 && (part !== 3 || left[2] < counts[2] || counts[2] === 0))
    const others = possible.filter((part) => part !== order.at(-1))
    const candidates = others.length > 0 ? others : possible
    const next =
      order.length === 0 && left[1] > 0
        ? 1
        : candidates.reduce((best, part) => (left[part] > left[best] ? part : best), candidates[0])
    order.push(next)
    left[next]--
  }
  return order
}
