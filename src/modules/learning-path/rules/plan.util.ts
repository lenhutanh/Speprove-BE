import type { PartKind } from '~/modules/content/public'
import { REVIEW_PLACES, SESSION_KIND, SessionKind } from '../learning-path.constants'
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

/** Every session of a stage in order: the parts, the reviews on their places, and the Mini test at the end (AC7). */
export const planStage = (counts: PartCounts, studyDays: number): SessionKind[] => {
  const plan = kindsOf(counts)
  for (const place of REVIEW_PLACES[studyDays] ?? []) plan.splice(place - 1, 0, SESSION_KIND.REVIEW)
  return [...plan, SESSION_KIND.MINI_TEST]
}
