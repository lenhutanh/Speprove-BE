import { randomBytes } from 'node:crypto'
import { PRICING_TYPE, PricingKey } from '~/modules/billing/public'
import type { PartKind } from '~/modules/content/public'
import type { LatestAnswerDto } from '~/modules/practice/public'
import { TASK_TYPE } from '../learning-path.constants'
import type { PathPrices, PathTask, PlannedTask } from '../learning-path.type'

type PricingRule = PricingKey & { points: number }

type TaskKind = Pick<PlannedTask, 'type' | 'part'>

const OBJECT_ID_BYTES = 12

export const newId = (): string => randomBytes(OBJECT_ID_BYTES).toString('hex')

export const priceOf = ({ type, part }: TaskKind, prices: PathPrices): number => {
  if (type === TASK_TYPE.VOCAB) return 0
  return type === TASK_TYPE.MOCK ? prices.mock[part] : prices.practice[part]
}

export const totalPrice = (tasks: TaskKind[], prices: PathPrices): number =>
  tasks.reduce((sum, task) => sum + priceOf(task, prices), 0)

export const toPathPrices = (rules: PricingRule[]): PathPrices => {
  const pointsOf = (type: PricingRule['type'], part: PartKind | null) => {
    const rule = rules.find((item) => item.type === type && item.part === part)
    if (!rule) throw new Error(`No price for ${type} part ${part}`)
    return rule.points
  }
  const byPart = (type: PricingRule['type']) => ({ 1: pointsOf(type, 1), 2: pointsOf(type, 2), 3: pointsOf(type, 3) })
  return {
    practice: byPart(PRICING_TYPE.PRACTICE),
    mock: byPart(PRICING_TYPE.MOCK),
    fullTest: pointsOf(PRICING_TYPE.MOCK, null)
  }
}

export const openTask = (task: PlannedTask, before: PathTask['before'] = null): PathTask => ({
  ...task,
  id: newId(),
  attemptId: null,
  mockTestId: null,
  before,
  result: null,
  doneAt: null
})

export type ReviewLink = { forecastSlug: string; forecastQuestionId: string }

/** A learned question to repeat, compared with its newest answer until now. */
export const reviewTask = (answer: LatestAnswerDto, link: ReviewLink): PathTask =>
  openTask(
    {
      type: TASK_TYPE.REVIEW,
      part: answer.part as PartKind,
      unitId: answer.unitId,
      questionId: answer.questionId,
      ...link,
      content: answer.content,
      wordCount: 0,
      mockType: null
    },
    { attemptId: answer.id, result: answer.summary }
  )
