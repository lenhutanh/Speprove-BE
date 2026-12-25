import type { PartKind } from '~/modules/content/public'
import {
  NEW_SESSIONS_PER_WEEK,
  PACE,
  Pace,
  SPLIT_LEVELS,
  SPLIT_MOVES,
  WEEKS_PER_STEP
} from '../learning-path.constants'
import type { PartCounts, PartScores } from '../learning-path.type'

const PARTS: readonly PartKind[] = [1, 2, 3]
// On a tie the first of the list wins
const WEAKEST_FIRST: readonly PartKind[] = [2, 3, 1]
const STRONGEST_FIRST: readonly PartKind[] = [1, 3, 2]
const ROUNDING = 1e-9

export const isFoundation = (band: number): boolean => band < SPLIT_LEVELS.foundationBelow

/** Sessions with new questions in a stage: the Mini test takes one place, reviews take what is above the weekly limit. */
export const newSessionsOf = (studyDays: number): number =>
  Math.min(studyDays * WEEKS_PER_STEP - 1, NEW_SESSIONS_PER_WEEK * WEEKS_PER_STEP)

const foundationSplit = (sessions: number): PartCounts => {
  const part1 = Math.ceil(sessions / 2)
  const rest = sessions - part1
  return { 1: part1, 2: Math.ceil(rest / 2), 3: Math.floor(rest / 2) }
}

export const equalSplit = (sessions: number): PartCounts => {
  const share = Math.floor(sessions / PARTS.length)
  const extra = sessions % PARTS.length
  return { 1: share + (extra > 1 ? 1 : 0), 2: share + (extra > 0 ? 1 : 0), 3: share }
}

const firstBy = (
  order: readonly PartKind[],
  scores: Record<PartKind, number>,
  isBetter: (a: number, b: number) => boolean
) => order.reduce((best, part) => (isBetter(scores[part], scores[best]) ? part : best))

/** Null when a part has no score yet: then nothing is known to be weak. */
const readGap = (scores: PartScores | null) => {
  if (!scores || PARTS.some((part) => scores[part] === null)) return null
  const known = scores as Record<PartKind, number>
  const weakest = firstBy(WEAKEST_FIRST, known, (a, b) => a < b - ROUNDING)
  const strongest = firstBy(STRONGEST_FIRST, known, (a, b) => a > b + ROUNDING)
  return { weakest, strongest, gap: known[strongest] - known[weakest] }
}

const movesFor = (gap: number, sessions: number, isGradual: boolean): number => {
  const { minGap, gapDivisor, shareDivisor, gradualMax } = SPLIT_MOVES
  if (gap < minGap - ROUNDING) return 0
  const moves = Math.min(Math.ceil((gap * sessions) / gapDivisor - ROUNDING), Math.floor(sessions / shareDivisor + 0.5))
  return isGradual ? Math.min(moves, gradualMax) : moves
}

/** One session goes to the weak part. The counts stay the same when every limit is reached. */
const moveOne = (counts: PartCounts, weak: PartKind, givers: PartKind[], min: PartCounts, max: number): PartCounts => {
  if (counts[weak] >= max) return counts
  for (const giver of givers) {
    if (counts[giver] <= min[giver]) continue
    const moved = { ...counts, [giver]: counts[giver] - 1, [weak]: counts[weak] + 1 }
    // Separate Part 3 sessions use the cue cards that were spoken, so they need enough Part 2 sessions
    if (moved[3] <= moved[2] + 1) return moved
    if (weak === 3 && giver === 1 && counts[2] < max) return { ...counts, 1: counts[1] - 1, 2: counts[2] + 1 }
  }
  return counts
}

type SplitInput = { studyDays: number; pace: Pace; band: number; scores: PartScores | null; isFirstStage: boolean }

/** How many sessions each part gets, and the weak part when a session moved to it (AC8, AC9, AC11). */
export const splitSessions = (input: SplitInput): { counts: PartCounts; weakPart: PartKind | null } => {
  const sessions = newSessionsOf(input.studyDays)
  if (isFoundation(input.band)) return { counts: foundationSplit(sessions), weakPart: null }

  const even = equalSplit(sessions)
  const found = readGap(input.scores)
  if (!found) return { counts: even, weakPart: null }

  const { weakest, strongest, gap } = found
  const isGradual = input.isFirstStage || input.band < SPLIT_LEVELS.fullFrom
  const givers = [strongest, ...PARTS.filter((part) => part !== weakest && part !== strongest)]
  const min: PartCounts = { 1: 1, 2: 2, 3: input.pace === PACE.LIGHT ? 1 : 0 }
  let counts = even
  for (let move = 0; move < movesFor(gap, sessions, isGradual); move++) {
    counts = moveOne(counts, weakest, givers, min, Math.ceil(sessions / 2))
  }
  return { counts, weakPart: counts === even ? null : weakest }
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
      order.length === 0 && left[1] > 0 ? 1 : candidates.reduce((best, part) => (left[part] > left[best] ? part : best))
    order.push(next)
    left[next]--
  }
  return order
}
