import { SessionKind, STOP_STATE, StopState } from '../learning-path.constants'
import type { PathStep, WeekState } from '../learning-path.type'
import { addDays, addWeeks, isStudyDay } from './day.util'
import { nextSession } from './progress.util'

export type RoadStop = { number: number; kind: SessionKind; state: StopState; date: string | null }

type RoadInput = { step: PathStep; week: WeekState | null; studyDays: number[]; today: string }

/** Study days of the sessions to come: the open ones of this week, then the study days of the weeks after. */
const comingDates = ({ week, studyDays, today }: RoadInput, count: number): string[] => {
  const next = nextSession(week)
  const weekEnd = week ? addWeeks(week.startDate, 1) : today
  let openThisWeek = week?.sessions.filter((session) => !session.doneAt).length ?? 0

  const dates: string[] = []
  if (next) {
    dates.push(next.date)
    openThisWeek--
  }
  for (
    let day = addDays(next && next.date > today ? next.date : today, 1);
    dates.length < count;
    day = addDays(day, 1)
  ) {
    if (!isStudyDay(day, studyDays)) continue
    if (day < weekEnd && openThisWeek-- <= 0) continue
    dates.push(day)
  }
  return dates
}

export const roadStops = (input: RoadInput): RoadStop[] => {
  const { plan, sessionsDone } = input.step
  const dates = comingDates(input, plan.length - sessionsDone)
  return plan.map((kind, index) => {
    const ahead = index - sessionsDone
    if (ahead < 0) return { number: index + 1, kind, state: STOP_STATE.DONE, date: null }
    return { number: index + 1, kind, state: ahead === 0 ? STOP_STATE.NEXT : STOP_STATE.LATER, date: dates[ahead] }
  })
}
