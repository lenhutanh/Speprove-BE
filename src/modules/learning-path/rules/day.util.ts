import { DAYS_PER_WEEK } from '../learning-path.constants'

// A day is a YYYY-MM-DD string in Vietnam time, so the calculation never touches hours or time zones
const DAY_MS = 24 * 60 * 60 * 1000

/** Midnight in Vietnam. */
export const startOfDay = (day: string): Date => new Date(`${day}T00:00:00+07:00`)

const toTime = (day: string): number => Date.parse(`${day}T00:00:00.000Z`)

export const addDays = (day: string, count: number): string =>
  new Date(toTime(day) + count * DAY_MS).toISOString().slice(0, 10)

export const daysBetween = (from: string, to: string): number => (toTime(to) - toTime(from)) / DAY_MS

export const addWeeks = (day: string, count: number): string => addDays(day, count * DAYS_PER_WEEK)

export const isStudyDay = (day: string, studyDays: number[]): boolean =>
  studyDays.includes(new Date(toTime(day)).getUTCDay() || DAYS_PER_WEEK)

export const studyDatesOfWeek = (startDate: string, studyDays: number[]): string[] =>
  Array.from({ length: DAYS_PER_WEEK }, (_, index) => addDays(startDate, index)).filter((day) =>
    isStudyDay(day, studyDays)
  )

export const weekStartOn = (pathStart: string, day: string): string =>
  addWeeks(pathStart, Math.floor(daysBetween(pathStart, day) / DAYS_PER_WEEK))
