import { vietnamDate } from '~/core/utils/period.util'
import type { Criterion, ScoredAnswerDto } from '~/modules/practice/public'
import { PART_KIND } from '~/modules/content/public'
import { Pace, REVIEW_SIZES, SESSION_KIND } from '../learning-path.constants'
import type { StageFocus, WeekState } from '../learning-path.type'
import { weakestCriterion } from './score.util'

const overallOf = (answer: ScoredAnswerDto): number => answer.summary.overall!

/**
 * The learned questions whose newest score is below the learning band: the lowest first, then the one not spoken for
 * longest. A question of today waits until tomorrow (AC52).
 */
export const listToReview = <T extends ScoredAnswerDto>(latest: T[], band: number, today: string): T[] =>
  latest
    .filter(({ summary, submittedAt }) => {
      return summary.overall !== null && summary.overall < band && vietnamDate(submittedAt) !== today
    })
    .sort((a, b) => overallOf(a) - overallOf(b) || a.submittedAt.getTime() - b.submittedAt.getTime())

/** For a review without such a question: learned ones that were not spoken for longest (AC53). */
export const listLongestAgo = <T extends ScoredAnswerDto>(latest: T[], today: string): T[] =>
  latest
    .filter(({ summary, submittedAt }) => summary.overall !== null && vietnamDate(submittedAt) !== today)
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime())

/** The first questions of the list that fit in one session (AC53). */
export const pickForReview = <T extends { part: number }>(list: T[], pace: Pace): T[] => {
  const { questions, cueCards } = REVIEW_SIZES[pace]
  let cards = 0
  return list.filter(({ part }) => part !== PART_KIND.TWO || ++cards <= cueCards).slice(0, questions)
}

export const lowestCriterionOf = ({ summary }: ScoredAnswerDto): Criterion | null => weakestCriterion(summary)

/** After a session: the question that is lowest in the weak criterion (AC16). */
export const suggestRepeat = <T extends ScoredAnswerDto>(answers: T[], weak: Criterion | null): T | null => {
  const scoreOf = ({ summary }: T) => {
    const known = weak ? summary[weak] : summary.overall
    return known ?? summary.overall ?? Number.MAX_VALUE
  }
  return answers.reduce<T | null>((low, item) => (low && scoreOf(low) <= scoreOf(item) ? low : item), null)
}

/** The question to repeat after the last session of today. Nothing once one of its questions was spoken again. */
export const repeatOfToday = <T extends ScoredAnswerDto>(
  week: WeekState | null,
  latest: T[],
  focus: StageFocus | null,
  today: string
): T | null => {
  const last = week?.sessions.filter((session) => session.doneAt).at(-1)
  const isNewWork = last?.kind !== SESSION_KIND.REVIEW && last?.kind !== SESSION_KIND.MINI_TEST
  if (!last?.doneAt || !isNewWork || vietnamDate(last.doneAt) !== today) return null

  const answers = last.tasks.flatMap((task) => latest.find((answer) => answer.questionId === task.questionId) ?? [])
  const isRepeated = last.tasks.some((task) => task.attemptId && !answers.some(({ id }) => id === task.attemptId))
  return isRepeated ? null : suggestRepeat(answers, focus?.criterion ?? null)
}
