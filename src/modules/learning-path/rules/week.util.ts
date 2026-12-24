import type { PartKind } from '~/modules/content/public'
import {
  BLOCKS_PER_SESSION,
  EXAM_MONTH_DAYS,
  LEVEL_SAMPLE_PARTS,
  STARTER_ANSWER_MINUTES,
  TASK_TYPE
} from '../learning-path.constants'
import type {
  Focus,
  Goal,
  PathPrices,
  PathSession,
  PathTask,
  PlannedTask,
  Schedule,
  WeekState
} from '../learning-path.type'
import { ContentChoice } from './content-choice.util'
import { daysBetween, studyDatesOfWeek } from './day.util'
import { minutesPerSession } from './milestone.util'
import { mockTask, openTask, partOfBlock, totalPrice } from './recipe.util'

type Block = PlannedTask[]

type Dates = { startDate: string; today: string; now: Date }

const isScored = ({ type }: PlannedTask): boolean => type !== TASK_TYPE.VOCAB

export const isExamMonth = (examDate: Goal['examDate'], today: string): boolean =>
  examDate !== null && daysBetween(today, examDate) >= 0 && daysBetween(today, examDate) <= EXAM_MONTH_DAYS

/** Days that no kept session uses: the coming ones first, then the missed ones, which wait until the week ends. */
const freeDates = (kept: PathSession[], studyDays: number[], { startDate, today }: Dates): string[] => {
  const taken = new Set(kept.map((session) => session.date))
  const free = studyDatesOfWeek(startDate, studyDays).filter((date) => !taken.has(date))
  return [...free.filter((date) => date >= today), ...free.filter((date) => date < today).reverse()]
}

const inOrder = (sessions: PathSession[]): PathSession[] =>
  [...sessions].sort((a, b) => a.date.localeCompare(b.date)).map((session, index) => ({ ...session, order: index + 1 }))

const withNewSessions = (
  kept: PathSession[],
  contents: { tasks: PlannedTask[]; minutes: number }[],
  studyDays: number[],
  dates: Dates
): PathSession[] => {
  const free = freeDates(kept, studyDays, dates)
  const added = contents
    .filter(({ tasks }) => tasks.length > 0)
    .slice(0, free.length)
    .map(({ tasks, minutes }) => ({ tasks: tasks.map(openTask), minutes }))
  const usedDates = free.slice(0, added.length).sort((a, b) => a.localeCompare(b))
  return inOrder([
    ...kept,
    ...added.map((session, index) => ({
      ...session,
      order: 0,
      date: usedDates[index],
      builtAt: dates.now,
      doneAt: null
    }))
  ])
}

type PathWeekInput = Dates & {
  schedule: Schedule
  focus: Focus | null
  examDate: Goal['examDate']
  choice: ContentChoice
  prices: PathPrices
  /** Only in the first week of the path: its price stays within the balance of the learner */
  budget: number | null
  kept: PathSession[]
}

export const buildPathSessions = (input: PathWeekInput): PathSession[] => {
  const { schedule, focus, choice, prices, budget, kept } = input
  const size = BLOCKS_PER_SESSION[schedule.pace]
  const sessions = Math.max(0, schedule.studyDays.length - kept.length)
  const firstPart = focus?.part ?? 1

  let blocks = Array.from({ length: sessions * size }, (_, index) =>
    choice.block(partOfBlock(index, firstPart), focus?.criterion ?? null)
  )
  if (blocks.length > 0 && isExamMonth(input.examDate, input.today)) {
    blocks[blocks.length - 1] = [mockTask(firstPart)]
  }
  if (budget !== null) blocks = withinBudget(blocks, size, budget, choice, prices)

  const contents = Array.from({ length: sessions }, (_, index) => ({
    tasks: blocks.slice(index * size, (index + 1) * size).flat(),
    minutes: minutesPerSession(schedule.pace)
  }))
  return withNewSessions(kept, contents, schedule.studyDays, input)
}

/** Shortens from the end: no second answer first, then only Part 1 answers, then one block per session. */
const withinBudget = (
  planned: Block[],
  blocksPerSession: number,
  budget: number,
  choice: ContentChoice,
  prices: PathPrices
): Block[] => {
  const blocks = [...planned]
  const isTooExpensive = () => totalPrice(blocks.flat(), prices) > budget
  const fromTheEnd = (shorten: (index: number) => Block) => {
    for (let index = blocks.length - 1; index >= 0 && isTooExpensive(); index--) blocks[index] = shorten(index)
  }

  fromTheEnd((index) => withoutRepeat(blocks[index]))
  fromTheEnd((index) => {
    const isPart1Answer = blocks[index].every((task) => task.part === 1 && task.type !== TASK_TYPE.MOCK)
    const simple = isPart1Answer ? [] : withoutRepeat(choice.block(1, null))
    return simple.length > 0 ? simple : blocks[index]
  })
  fromTheEnd((index) => (index % blocksPerSession === 0 ? blocks[index] : []))
  return blocks
}

const withoutRepeat = (block: Block): Block => {
  const firstScored = block.findIndex(isScored)
  return block.filter((task, index) => !isScored(task) || index === firstScored)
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

type StarterWeekInput = Dates & { studyDays: number[]; missing: PartKind[]; choice: ContentChoice; kept: PathSession[] }

export const buildStarterSessions = (input: StarterWeekInput): PathSession[] => {
  const { studyDays, missing, choice, kept } = input
  const answers = choice.answers(missing)
  const days = Math.min(answers.length, Math.max(1, studyDays.length - kept.length))

  let next = 0
  const contents = Array.from({ length: days }, (_, index) => {
    const size = Math.ceil((answers.length - next) / (days - index))
    const tasks = answers.slice(next, (next += size))
    return { tasks, minutes: tasks.length * STARTER_ANSWER_MINUTES }
  })
  return withNewSessions(kept, contents, studyDays, input)
}

export const hasDoneTask = (session: PathSession): boolean => session.tasks.some((task) => task.doneAt)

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

/** Replaces the questions that an administrator has hidden, or taken out of the forecast, since the week was built. */
export const replaceHidden = (
  session: PathSession,
  hiddenQuestionIds: string[],
  choice: ContentChoice,
  focus: Focus | null
): PathSession => {
  const isHidden = (task: PathTask) => task.questionId !== null && hiddenQuestionIds.includes(task.questionId)
  const hiddenUnits = new Set(session.tasks.filter(isHidden).map((task) => task.unitId))

  const replaced = new Set<string | null>()
  const tasks = session.tasks.flatMap((task) => {
    if (!hiddenUnits.has(task.unitId)) return [task]
    if (replaced.has(task.unitId)) return []
    replaced.add(task.unitId)

    const block = session.tasks.filter((item) => item.unitId === task.unitId)
    const answered = block.filter((item) => item.doneAt)
    if (answered.length > 0) return answered
    const parts = [...new Set(block.map((item) => item.part))]
    return parts.flatMap((part) => choice.block(part, focus?.criterion ?? null).map(openTask))
  })
  return { ...session, tasks }
}
