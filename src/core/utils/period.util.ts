const DAY_MS = 24 * 60 * 60 * 1000
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000

export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh'
export const STATS_DAYS = [7, 30, 90] as const
export const DEFAULT_STATS_DAYS = 30

export type StatsDays = (typeof STATS_DAYS)[number]

export type Period = { days: StatsDays; from: Date; previousFrom: Date; beforePreviousFrom: Date }

export type Compared = { current: number; previous: number }

const vietnamMidnight = (at: number): number =>
  Math.floor((at + VIETNAM_OFFSET_MS) / DAY_MS) * DAY_MS - VIETNAM_OFFSET_MS

export const vietnamDate = (at: Date): string => new Date(at.getTime() + VIETNAM_OFFSET_MS).toISOString().slice(0, 10)

export const vietnamHour = (at: Date): number => new Date(at.getTime() + VIETNAM_OFFSET_MS).getUTCHours()

export const periodOf = (days: StatsDays, now = Date.now()): Period => {
  const tomorrow = vietnamMidnight(now) + DAY_MS
  const startOf = (periods: number) => new Date(tomorrow - periods * days * DAY_MS)
  return { days, from: startOf(1), previousFrom: startOf(2), beforePreviousFrom: startOf(3) }
}

const datesOf = ({ days, from }: Period): string[] =>
  Array.from({ length: days }, (_, index) => vietnamDate(new Date(from.getTime() + index * DAY_MS)))

export const fillDays = <T extends { date: string }>(period: Period, rows: T[], emptyOn: (date: string) => T): T[] => {
  const byDate = new Map(rows.map((row) => [row.date, row]))
  return datesOf(period).map((date) => byDate.get(date) ?? emptyOn(date))
}
