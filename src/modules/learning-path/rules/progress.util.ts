import { vietnamDate } from '~/core/utils/period.util'
import type { ScoredAnswerDto } from '~/modules/practice/public'
import { NEWS_MAX, SESSION_KIND } from '../learning-path.constants'
import type { PathNews, PathSession, PathState, WeekState } from '../learning-path.type'

export const nextSession = (week: WeekState | null): PathSession | null =>
  week?.sessions.find((session) => !session.doneAt) ?? null

export const hasDoneTask = (session: PathSession): boolean => session.tasks.some((task) => task.doneAt)

export const replaceSession = (week: WeekState, changed: PathSession): WeekState => ({
  ...week,
  sessions: week.sessions.map((session) => (session.id === changed.id ? changed : session))
})

/**
 * Gives each task the newest answer with words that was sent after the session opened. It does not matter where the
 * learner opened the question. `until` leaves out the answers from that day on.
 */
export const recordAnswers = (session: PathSession, latest: ScoredAnswerDto[], until?: string): PathSession => {
  const { builtAt } = session
  if (!builtAt || session.doneAt) return session
  const isInTime = ({ submittedAt }: ScoredAnswerDto) =>
    submittedAt >= builtAt && (!until || vietnamDate(submittedAt) < until)

  const tasks = session.tasks.map((task) => {
    const answer = latest.find((item) => item.questionId === task.questionId && isInTime(item))
    if (!answer || answer.id === task.attemptId) return task
    return { ...task, attemptId: answer.id, result: answer.summary, doneAt: task.doneAt ?? answer.submittedAt }
  })
  return { ...session, tasks }
}

/** A review and a Mini test do not end with their tasks: the learner, or the test, closes them. */
export const closeWhenDone = (session: PathSession): PathSession => {
  const isClosedByHand = session.kind === SESSION_KIND.REVIEW || session.kind === SESSION_KIND.MINI_TEST
  const doneAt = session.tasks.map((task) => task.doneAt)
  if (session.doneAt || isClosedByHand || doneAt.length === 0 || doneAt.includes(null)) return session
  return { ...session, doneAt: new Date(Math.max(...doneAt.map(Number))) }
}

/** The time a finished session really took: a review without a repeat and a skipped test took none. */
export const studiedMinutes = (session: PathSession, hasTest: boolean): number => {
  if (session.kind === SESSION_KIND.MINI_TEST) return hasTest ? session.minutes : 0
  return session.kind === SESSION_KIND.REVIEW && !hasDoneTask(session) ? 0 : session.minutes
}

export const countInMilestone = (path: PathState, minutes: number): PathState['current'] =>
  path.current && {
    ...path.current,
    minutesDone: path.current.minutesDone + minutes,
    sessionsDone: path.current.sessionsDone + 1
  }

export const addNews = (news: PathNews[], ...added: PathNews[]): PathNews[] => [...news, ...added].slice(-NEWS_MAX)
