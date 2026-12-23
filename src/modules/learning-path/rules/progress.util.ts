import { vietnamDate } from '~/core/utils/period.util'
import type { CompletedMockTestDto, ScoredAnswerDto } from '~/modules/practice/public'
import { NEWS_MAX, NEWS_TYPE, REWARD_POINTS, TASK_TYPE, WEEKS_PER_STEP } from '../learning-path.constants'
import type { PathNews, PathSession, PathState, PathStep, PathTask, WeekState } from '../learning-path.type'
import { addWeeks } from './day.util'
import { newId } from './recipe.util'

type Match = { session: PathSession; task: PathTask }

const openTasks = (week: WeekState): Match[] =>
  week.sessions.flatMap((session) => session.tasks.filter((task) => !task.doneAt).map((task) => ({ session, task })))

const isAnswer = ({ type }: PathTask) => type === TASK_TYPE.ANSWER || type === TASK_TYPE.REDO

/** Gives each scored answer and mock test, in time order, to the first open task that waits for it. */
export const applyResults = (
  source: WeekState,
  answers: ScoredAnswerDto[],
  mockTests: CompletedMockTestDto[]
): WeekState => {
  const week = structuredClone(source)
  const weekEnd = addWeeks(week.startDate, 1)
  const usedIds = new Set(
    week.sessions.flatMap(({ tasks }) => tasks.flatMap((task) => [task.attemptId, task.mockTestId]))
  )
  const isNew = (id: string, at: Date) => !usedIds.has(id) && vietnamDate(at) < weekEnd

  const inTime = answers
    .filter((answer) => isNew(answer.id, answer.submittedAt))
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime())
  for (const { id, questionId, summary, submittedAt } of inTime) {
    const match = openTasks(week).find(
      ({ session, task }) => isAnswer(task) && task.questionId === questionId && submittedAt >= session.builtAt
    )
    if (match) Object.assign(match.task, { attemptId: id, result: summary, doneAt: submittedAt })
  }

  for (const { id, type, finishedAt } of mockTests.filter((test) => isNew(test.id, test.finishedAt))) {
    const match = openTasks(week).find(({ session, task }) => task.mockType === type && finishedAt >= session.builtAt)
    if (match) Object.assign(match.task, { mockTestId: id, doneAt: finishedAt })
  }
  return week
}

export const findTask = (week: WeekState | null, taskId: string): PathTask | undefined =>
  week?.sessions.flatMap((session) => session.tasks).find((task) => task.id === taskId)

export const completeTask = (source: WeekState, taskId: string, now: Date): WeekState => {
  const week = structuredClone(source)
  const task = findTask(week, taskId)
  if (task && !task.doneAt) task.doneAt = now
  return week
}

export const closeSessions = (week: WeekState): WeekState => ({
  ...week,
  sessions: week.sessions.map((session) => {
    const doneAt = session.tasks.map((task) => task.doneAt)
    if (session.doneAt || doneAt.length === 0 || doneAt.includes(null)) return session
    return { ...session, doneAt: new Date(Math.max(...doneAt.map(Number))) }
  })
})

/** Sessions that are done in `after` and were not in `before`. */
export const newlyDone = (before: WeekState | null, after: WeekState | null): PathSession[] => {
  const doneCount = (week: WeekState | null) => week?.sessions.filter((session) => session.doneAt) ?? []
  const known = new Set(doneCount(before).flatMap((session) => session.tasks.map((task) => task.id)))
  return doneCount(after).filter((session) => session.tasks.some((task) => !known.has(task.id)))
}

export const nextSession = (week: WeekState | null): PathSession | null =>
  week?.sessions.find((session) => !session.doneAt) ?? null

export const newStep = (number: number, studyDays: number[], sessionsDone = 0): PathStep => ({
  id: newId(),
  number,
  sessionsPlanned: studyDays.length * WEEKS_PER_STEP,
  sessionsDone
})

export const countSessions = (path: PathState, done: PathSession[]): PathState => {
  const minutes = done.reduce((sum, session) => sum + session.minutes, 0)
  const { current, step } = path
  return {
    ...path,
    step: { ...step, sessionsDone: step.sessionsDone + done.length },
    current: current && {
      ...current,
      minutesDone: current.minutesDone + minutes,
      sessionsDone: current.sessionsDone + done.length
    }
  }
}

export const addNews = (news: PathNews[], ...added: PathNews[]): PathNews[] => [...news, ...added].slice(-NEWS_MAX)

/** A step that is full makes room for the next one. Extra sessions go on into it. */
export const finishSteps = (path: PathState, now: Date): { path: PathState; finished: PathStep[] } => {
  const finished: PathStep[] = []
  let step = path.step
  while (step.sessionsDone >= step.sessionsPlanned) {
    finished.push(step)
    step = newStep(step.number + 1, path.studyDays, step.sessionsDone - step.sessionsPlanned)
  }
  const news = finished.map(({ id }): PathNews => ({
    key: id,
    type: NEWS_TYPE.STEP_DONE,
    points: REWARD_POINTS.STEP,
    at: now,
    passed: null
  }))
  return { path: { ...path, step, news: addNews(path.news, ...news) }, finished }
}
