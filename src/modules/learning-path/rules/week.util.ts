import type { PartKind } from '~/modules/content/public'
import {
  DAYS_PER_WEEK,
  EXAM_MONTH_DAYS,
  LEVEL_SAMPLE_PARTS,
  NEW_SESSIONS_PER_WEEK,
  SESSION_KIND,
  STARTER_ANSWER_MINUTES
} from '../learning-path.constants'
import type { Goal, PathSession, PathStep, PathTask, WeekState } from '../learning-path.type'
import type { ContentChoice } from './content-choice.util'
import { daysBetween, studyDatesOfWeek } from './day.util'
import { hasNewQuestions } from './plan.util'
import { hasDoneTask } from './progress.util'
import { newId, openTask } from './task.util'

export const isExamMonth = (examDate: Goal['examDate'], today: string): boolean =>
  examDate !== null && daysBetween(today, examDate) >= 0 && daysBetween(today, examDate) <= EXAM_MONTH_DAYS

type FreeDatesInput = { taken: PathSession[]; count: number; studyDays: number[]; startDate: string; today: string }

/** Days for sessions to come: the coming study days first, then the missed ones, which wait until the week ends. */
const freeDates = ({ taken, count, studyDays, startDate, today }: FreeDatesInput): string[] => {
  const used = new Set(taken.map((session) => session.date))
  const free = studyDatesOfWeek(startDate, studyDays).filter((date) => !used.has(date))
  return [...free.filter((date) => date >= today), ...free.filter((date) => date < today).reverse()]
    .slice(0, count)
    .sort((a, b) => a.localeCompare(b))
}

const inOrder = (sessions: PathSession[]): PathSession[] =>
  sessions.map((session, index) => ({ ...session, order: index + 1 }))

type LayOutInput = {
  /** The sessions of this week until now, and the one that was opened in a week before */
  sessions: PathSession[]
  step: PathStep
  studyDays: number[]
  startDate: string
  today: string
  minutes: number
}

/**
 * The finished sessions of the week, then the next ones of the stage, one for each study day left (AC18, AC19). An open
 * session keeps its questions. At most 5 sessions of a week have new questions (AC7).
 */
export const layOutSessions = (input: LayOutInput): PathSession[] => {
  const { step, studyDays, startDate, today, minutes } = input
  const done = input.sessions.filter((session) => session.doneAt)
  const open = input.sessions.find((session) => !session.doneAt && session.builtAt)

  const room = Math.max(open ? 1 : 0, studyDays.length - done.length)
  let withNewQuestions = done.filter((session) => hasNewQuestions(session.kind)).length
  const kinds = step.plan.slice(step.sessionsDone, step.sessionsDone + room)
  const limit = kinds.findIndex((kind) => hasNewQuestions(kind) && ++withNewQuestions > NEW_SESSIONS_PER_WEEK)
  const allowed = limit === -1 ? kinds.length : Math.max(limit, open ? 1 : 0)

  const dates = freeDates({ taken: done, count: allowed, studyDays, startDate, today })
  const coming = kinds.slice(0, Math.max(dates.length, open ? 1 : 0)).map((kind, index): PathSession => {
    if (index === 0 && open) return { ...open, date: dates[0] ?? open.date }
    return {
      id: newId(),
      kind,
      stepId: step.id,
      number: step.sessionsDone + index + 1,
      order: 0,
      date: dates[index],
      minutes,
      builtAt: null,
      doneAt: null,
      tasks: []
    }
  })
  return inOrder([...done, ...coming])
}

/** What the level sample still needs, in the order it is asked. */
export const missingSampleParts = (answeredParts: number[]): PartKind[] => {
  const left = [...answeredParts]
  return LEVEL_SAMPLE_PARTS.filter((part) => {
    const index = left.indexOf(part)
    if (index !== -1) left.splice(index, 1)
    return index === -1
  })
}

type StarterWeekInput = {
  startDate: string
  today: string
  now: Date
  studyDays: number[]
  missing: PartKind[]
  choice: ContentChoice
  kept: PathSession[]
}

export const buildStarterSessions = (input: StarterWeekInput): PathSession[] => {
  const { studyDays, missing, choice, kept, startDate, today, now } = input
  const answers = choice.sample(missing)
  const count = Math.min(answers.length, Math.max(1, studyDays.length - kept.length))
  const dates = freeDates({ taken: kept, count, studyDays, startDate, today })

  let next = 0
  const added = dates.map((date, index): PathSession => {
    const size = Math.ceil((answers.length - next) / (dates.length - index))
    const tasks = answers.slice(next, (next += size)).map((task) => openTask(task))
    return {
      id: newId(),
      kind: SESSION_KIND.MIXED,
      stepId: null,
      number: null,
      order: 0,
      date,
      minutes: tasks.length * STARTER_ANSWER_MINUTES,
      builtAt: now,
      doneAt: null,
      tasks
    }
  })
  return inOrder([...kept, ...added].sort((a, b) => a.date.localeCompare(b.date)))
}

/** Only the answered questions stay, because the ones that are still needed are asked again. */
export const answeredSessions = (sessions: PathSession[], now: Date): PathSession[] =>
  sessions
    .filter(hasDoneTask)
    .map((session) => (session.doneAt ? session : { ...session, tasks: doneTasks(session), doneAt: now }))

const doneTasks = (session: PathSession): PathTask[] => session.tasks.filter((task) => task.doneAt)

export const openParts = (week: WeekState): PartKind[] =>
  week.sessions
    .flatMap((session) => session.tasks.flatMap((task) => (task.doneAt ? [] : [task.part])))
    .sort((a, b) => a - b)

/** The questions of the open tasks, each with its link to the forecast. */
export const openQuestions = (session: PathSession): Map<string, string | null> =>
  new Map(
    session.tasks.flatMap(({ questionId, forecastQuestionId, doneAt }) =>
      questionId && !doneAt ? [[questionId, forecastQuestionId] as const] : []
    )
  )

/** Study days that passed without a visit, in the weeks between the last one and this one. */
export const daysWithoutVisit = (lastWeekStart: string, startDate: string, studyDays: number[]): number =>
  Math.max(0, daysBetween(lastWeekStart, startDate) / DAYS_PER_WEEK - 1) * studyDays.length
