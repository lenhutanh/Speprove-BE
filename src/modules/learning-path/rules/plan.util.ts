import type { PartKind } from '~/modules/content/public'
import { SESSION_KIND, SessionKind, SESSIONS_PER_REVIEW } from '../learning-path.constants'
import type { PartCounts, PathStep } from '../learning-path.type'
import { orderParts } from './split.util'

const KIND_OF_PART: Record<PartKind, SessionKind> = {
  1: SESSION_KIND.PART_1,
  2: SESSION_KIND.PART_2,
  3: SESSION_KIND.PART_3
}

const NEW_KINDS: readonly SessionKind[] = [
  SESSION_KIND.PART_1,
  SESSION_KIND.PART_2,
  SESSION_KIND.PART_3,
  SESSION_KIND.MIXED
]

export const hasNewQuestions = (kind: SessionKind): boolean => NEW_KINDS.includes(kind)

export const hasMiniTest = ({ plan }: Pick<PathStep, 'plan'>): boolean => plan.includes(SESSION_KIND.MINI_TEST)

export const kindsOf = (counts: PartCounts): SessionKind[] => orderParts(counts).map((part) => KIND_OF_PART[part])

/** After which learning sessions a review comes: spread evenly, the last one right before the Mini test (AC7). */
const reviewsAfter = (sessions: number): number[] => {
  const reviews = Math.max(1, Math.round(sessions / SESSIONS_PER_REVIEW))
  return Array.from({ length: reviews }, (_, index) => Math.floor(((index + 1) * sessions) / reviews))
}

/** Every session of a stage in order: the parts with the reviews between them, and the Mini test at the end (AC7). */
export const planStage = (counts: PartCounts): SessionKind[] => {
  const kinds = kindsOf(counts)
  const reviews = reviewsAfter(kinds.length)
  const plan = kinds.flatMap((kind, index) => (reviews.includes(index + 1) ? [kind, SESSION_KIND.REVIEW] : [kind]))
  return [...plan, SESSION_KIND.MINI_TEST]
}
