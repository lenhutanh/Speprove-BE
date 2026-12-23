import { randomBytes } from 'node:crypto'
import { PRICING_TYPE, PricingKey } from '~/modules/billing/public'
import type { PartKind } from '~/modules/content/public'
import type { Criterion } from '~/modules/practice/public'
import { BLOCKS_PER_SESSION, MOCK_TYPE_BY_PART, Pace, TASK_TYPE, TaskType } from '../learning-path.constants'
import type { PathPrices, PathTask, PlannedTask } from '../learning-path.type'

const PART_COUNT = 3

type PricingRule = PricingKey & { points: number }

/** `other` is another question of the same topic or cue card. */
export type RecipeTask = { type: TaskType; other?: boolean }

const { ANSWER, REDO, VOCAB } = TASK_TYPE

// What a block of 15 minutes holds, by its part and the criterion of the week (requirements AC17)
export const recipeOf = (part: PartKind, criterion: Criterion | null): RecipeTask[] => {
  const wordsFirst = criterion === 'lexical'
  if (part === 2) return wordsFirst ? [{ type: VOCAB }, { type: ANSWER }] : [{ type: ANSWER }, { type: VOCAB }]
  return wordsFirst
    ? [{ type: VOCAB }, { type: ANSWER }, { type: ANSWER, other: true }]
    : [{ type: ANSWER }, { type: REDO }, { type: VOCAB }]
}

export const partOfBlock = (index: number, firstPart: PartKind): PartKind =>
  (((firstPart - 1 + index) % PART_COUNT) + 1) as PartKind

export const priceOf = ({ type, part }: Pick<PlannedTask, 'type' | 'part'>, prices: PathPrices): number => {
  if (type === TASK_TYPE.VOCAB) return 0
  return type === TASK_TYPE.MOCK ? prices.mock[part] : prices.practice[part]
}

export const toPathPrices = (rules: PricingRule[]): PathPrices => {
  const pointsOf = (type: PricingRule['type'], part: PartKind) => {
    const rule = rules.find((item) => item.type === type && item.part === part)
    if (!rule) throw new Error(`No price for ${type} part ${part}`)
    return rule.points
  }
  const byPart = (type: PricingRule['type']) => ({ 1: pointsOf(type, 1), 2: pointsOf(type, 2), 3: pointsOf(type, 3) })
  return { practice: byPart(PRICING_TYPE.PRACTICE), mock: byPart(PRICING_TYPE.MOCK) }
}

export const totalPrice = (tasks: Pick<PlannedTask, 'type' | 'part'>[], prices: PathPrices): number =>
  tasks.reduce((sum, task) => sum + priceOf(task, prices), 0)

export const creditsPerWeek = (sessions: number, pace: Pace, prices: PathPrices): number =>
  Array.from({ length: sessions * BLOCKS_PER_SESSION[pace] }, (_, index) => partOfBlock(index, 1)).reduce(
    (sum, part) =>
      sum +
      totalPrice(
        recipeOf(part, null).map(({ type }) => ({ type, part })),
        prices
      ),
    0
  )

export const mockTask = (part: PartKind): PlannedTask => ({
  type: TASK_TYPE.MOCK,
  part,
  unitId: null,
  questionId: null,
  forecastQuestionId: null,
  forecastSlug: null,
  content: null,
  wordCount: 0,
  mockType: MOCK_TYPE_BY_PART[part]
})

const OBJECT_ID_BYTES = 12

export const newId = (): string => randomBytes(OBJECT_ID_BYTES).toString('hex')

export const openTask = (task: PlannedTask): PathTask => ({
  ...task,
  id: newId(),
  attemptId: null,
  mockTestId: null,
  result: null,
  doneAt: null
})
