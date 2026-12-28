import { vietnamDate } from '~/core/utils/period.util'
import type { Criterion, ScoredAnswerDto } from '~/modules/practice/public'
import { PART_KIND } from '~/modules/content/public'
import { Pace, REVIEW_INTERVALS, REVIEW_SIZES } from '../learning-path.constants'
import { addDays } from './day.util'
import { weakestCriterion } from './score.util'

const overallOf = (answer: ScoredAnswerDto): number => answer.summary.overall!

type ReviewInput<T> = {
  latest: T[]
  /** Every answer of the stage, to count the days on which a question was spoken */
  spoken: ScoredAnswerDto[]
  band: number
  since: Date
}

/**
 * The questions of this stage whose newest score is below the learning band, once they are due (AC52). Each day on which
 * a question was spoken makes the next wait longer. The one that is overdue for longest comes first, then the lower score.
 */
export const listToReview = <T extends ScoredAnswerDto>(
  { latest, spoken, band, since }: ReviewInput<T>,
  today: string
): T[] => {
  const daysOf = new Map<string, Set<string>>()
  for (const { questionId, submittedAt } of spoken) {
    daysOf.set(questionId, (daysOf.get(questionId) ?? new Set()).add(vietnamDate(submittedAt)))
  }
  const dueOn = ({ questionId, submittedAt }: T): string => {
    const days = Math.min(daysOf.get(questionId)?.size ?? 1, REVIEW_INTERVALS.length)
    return addDays(vietnamDate(submittedAt), REVIEW_INTERVALS[days - 1])
  }
  return latest
    .filter(({ summary, submittedAt }) => submittedAt >= since && summary.overall !== null && summary.overall < band)
    .map((answer) => ({ answer, due: dueOn(answer) }))
    .filter(({ due }) => due <= today)
    .sort(
      (a, b) =>
        a.due.localeCompare(b.due) ||
        overallOf(a.answer) - overallOf(b.answer) ||
        a.answer.submittedAt.getTime() - b.answer.submittedAt.getTime()
    )
    .map(({ answer }) => answer)
}

/** For a review without such a question: the ones of this stage that were not spoken for longest (AC53). */
export const listLongestAgo = <T extends ScoredAnswerDto>(latest: T[], since: Date, today: string): T[] =>
  latest
    .filter(
      ({ summary, submittedAt }) =>
        submittedAt >= since && summary.overall !== null && vietnamDate(submittedAt) !== today
    )
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime())

/** The first questions of the list that fit in one session (AC53). */
export const pickForReview = <T extends { part: number }>(list: T[], pace: Pace): T[] => {
  const { questions, cueCards } = REVIEW_SIZES[pace]
  let cards = 0
  return list.filter(({ part }) => part !== PART_KIND.TWO || ++cards <= cueCards).slice(0, questions)
}

export const lowestCriterionOf = ({ summary }: ScoredAnswerDto): Criterion | null => weakestCriterion(summary)
