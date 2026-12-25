import { LevelTestDto, MOCK_TEST_STATUS } from '~/modules/practice/public'
import { PATH_PHASE, SESSION_KIND, TASK_TYPE } from '../learning-path.constants'
import type { CurrentMilestone, PathSession, PathState, PathStep, WeekState } from '../learning-path.type'
import { startOfDay } from './day.util'
import { isSilent } from './level-test.util'
import { kindsOf } from './plan.util'
import { nextSession } from './progress.util'
import { equalSplit } from './split.util'
import { newId } from './task.util'

type OldMilestone = CurrentMilestone & { waitFrom?: string | null }

/** Paths that were saved before the stages had a plan are converted at their next sync (AC43). */
export const isOldPath = ({ step }: PathState): boolean => step !== null && !step.plan?.length

const isStarted = (session: PathSession): boolean =>
  session.tasks.some((task) => task.type === TASK_TYPE.ANSWER && task.doneAt)

export const highestMeasured = (tests: LevelTestDto[]): number | null => {
  const counted = tests.filter((test) => test.status === MOCK_TEST_STATUS.COMPLETED && !isSilent(test))
  const bands = counted.flatMap(({ result }) => result?.overall ?? [])
  return bands.length > 0 ? Math.max(...bands) : null
}

const convertMilestone = (current: OldMilestone, step: PathStep): CurrentMilestone => {
  const { waitFrom, ...rest } = current
  return { ...rest, triedInStep: waitFrom ? step.number : null }
}

/** The learner finishes the stage by its old size: the places left get the equal split, without review and Mini test. */
export const convertPath = (path: PathState, week: WeekState | null, tests: LevelTestDto[]): PathState => {
  const measuredBand = highestMeasured(tests)
  const old = path.step!
  if (path.phase === PATH_PHASE.STARTER) return { ...path, measuredBand, step: null }

  const open = nextSession(week)
  const mixed = old.sessionsDone + (open && isStarted(open) ? 1 : 0)
  const plan = [
    ...Array.from({ length: mixed }, () => SESSION_KIND.MIXED),
    ...kindsOf(equalSplit(Math.max(0, old.sessionsPlanned - mixed)))
  ]
  const startedAt = startOfDay(path.current?.startedAt ?? path.startDate)
  return {
    ...path,
    measuredBand,
    current: path.current && convertMilestone(path.current, old),
    step: {
      id: old.id,
      number: old.number,
      plan,
      sessionsPlanned: plan.length,
      sessionsDone: old.sessionsDone,
      themes: [],
      focus: { part: null, criterion: null },
      startedAt,
      scoresFrom: startedAt,
      missed: 0,
      sessionsRewarded: false,
      testRewardId: newId(),
      miniTestId: null,
      testDoneBy: null
    }
  }
}

const convertSession = (session: PathSession, stepId: string | null): PathSession => ({
  ...session,
  id: session.id ?? newId(),
  kind: SESSION_KIND.MIXED,
  stepId,
  number: null,
  tasks: session.tasks.map((task) => ({ ...task, before: null }))
})

/** Finished sessions stay. The open one stays when it was started, with only its questions; the others are planned again. */
export const convertWeek = (week: WeekState, { phase, step }: PathState): WeekState => {
  const isStarter = phase === PATH_PHASE.STARTER
  const open = nextSession(week)
  const kept = week.sessions.filter(
    (session) => isStarter || session.doneAt || (session === open && isStarted(session))
  )
  return {
    ...week,
    sessions: kept.map((session) => {
      const converted = convertSession(session, step?.id ?? null)
      if (session.doneAt) return converted
      return { ...converted, tasks: converted.tasks.filter((task) => task.type === TASK_TYPE.ANSWER) }
    })
  }
}
