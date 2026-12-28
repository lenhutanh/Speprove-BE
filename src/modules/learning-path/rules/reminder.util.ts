import { LEVEL_TEST_TYPE } from '~/modules/practice/public'
import {
  BREAK_DAYS,
  BREAK_REMINDERS_MAX,
  EXAM_REMINDER_DAYS,
  REMINDER_HOUR,
  REMINDER_KIND,
  SessionKind
} from '../learning-path.constants'
import type { PathReminder, PathState, StageScore, WeekState } from '../learning-path.type'
import { addDays, daysBetween, isStudyDay } from './day.util'
import { testToOffer } from './level-test.util'
import { nextSession } from './progress.util'

export const NEW_REMINDER: PathReminder = {
  isOn: true,
  hour: REMINDER_HOUR.DEFAULT,
  breakReminders: 0,
  testToldInStep: null
}

/** `state` is what the path remembers once the reminder was sent. */
export type Reminder = { state?: Partial<PathReminder> } & (
  | { kind: typeof REMINDER_KIND.EXAM; days: number }
  | { kind: typeof REMINDER_KIND.MILESTONE_TEST; band: number }
  | { kind: typeof REMINDER_KIND.BREAK; isLast: boolean }
  | { kind: typeof REMINDER_KIND.SESSION; session: SessionKind; minutes: number }
)

/** Someone who starts a path today is not on a break, however old the last answer is. */
const daysAway = ({ startDate }: PathState, lastAnswerOn: string | null, today: string): number =>
  daysBetween(lastAnswerOn && lastAnswerOn > startDate ? lastAnswerOn : startDate, today)

/** A learner who practices again gets the reminders of the next break from the start (AC57). */
export const refreshReminder = (path: PathState, lastAnswerOn: string | null, today: string): PathReminder =>
  daysAway(path, lastAnswerOn, today) < BREAK_DAYS.FIRST ? { ...path.reminder, breakReminders: 0 } : path.reminder

const examReminder = ({ builtFor: { examDate } }: PathState, today: string): Reminder | null => {
  const days = examDate && daysBetween(today, examDate)
  return days && EXAM_REMINDER_DAYS.includes(days) ? { kind: REMINDER_KIND.EXAM, days } : null
}

/** Told once in a stage. A paid test is never advertised. */
const testReminder = (path: PathState, stageScores: StageScore[], today: string): Reminder | null => {
  const { step, current, reminder, activeTestId } = path
  if (!step || !current || activeTestId || reminder.testToldInStep === step.number) return null
  const offer = testToOffer({ path, stageScores, today })
  if (offer?.kind !== LEVEL_TEST_TYPE.MILESTONE || offer.isPaid) return null
  return { kind: REMINDER_KIND.MILESTONE_TEST, band: current.band, state: { testToldInStep: step.number } }
}

const breakReminder = (path: PathState, lastAnswerOn: string | null, today: string): Reminder | null => {
  const { studyDays, reminder } = path
  const away = daysAway(path, lastAnswerOn, today)
  const hasMissedDay = Array.from({ length: Math.max(0, away - 1) }, (_, index) => addDays(today, -index - 1)).some(
    (day) => isStudyDay(day, studyDays)
  )
  if (!hasMissedDay || away < BREAK_DAYS.FIRST) return null
  // Someone who is found after a week or more gets only the last one, not two in a row
  const isLast = away >= BREAK_DAYS.LAST
  if (!isLast && reminder.breakReminders > 0) return null
  return { kind: REMINDER_KIND.BREAK, isLast, state: { breakReminders: isLast ? BREAK_REMINDERS_MAX : 1 } }
}

const sessionReminder = ({ studyDays, reminder }: PathState, week: WeekState | null, today: string) => {
  const session = nextSession(week)
  if (reminder.breakReminders > 0 || !session?.builtAt || session.date > today || !isStudyDay(today, studyDays)) {
    return null
  }
  return { kind: REMINDER_KIND.SESSION, session: session.kind, minutes: session.minutes }
}

type ReminderInput = {
  path: PathState
  week: WeekState | null
  stageScores: StageScore[]
  /** The day of the last answer, scored or not */
  lastAnswerOn: string | null
  today: string
}

/** The one reminder of today, or nothing (AC56, AC57). */
export const pickReminder = ({ path, week, stageScores, lastAnswerOn, today }: ReminderInput): Reminder | null => {
  const { examDate } = path.builtFor
  const isOver = examDate !== null && examDate < today
  if (isOver || lastAnswerOn === today || path.reminder.breakReminders >= BREAK_REMINDERS_MAX) return null
  return (
    examReminder(path, today) ??
    testReminder(path, stageScores, today) ??
    breakReminder(path, lastAnswerOn, today) ??
    sessionReminder(path, week, today)
  )
}
