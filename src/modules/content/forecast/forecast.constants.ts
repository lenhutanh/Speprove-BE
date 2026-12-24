import { PART_KIND } from '../question/question.constants'

export const FORECAST_TOKENS = {
  IForecastRepository: Symbol('IForecastRepository')
} as const

export const FORECAST_STATUS = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED'
} as const

export type ForecastStatusType = (typeof FORECAST_STATUS)[keyof typeof FORECAST_STATUS]

export const FORECAST_STATUS_FLOW: Record<ForecastStatusType, readonly ForecastStatusType[]> = {
  [FORECAST_STATUS.DRAFT]: [FORECAST_STATUS.PUBLISHED],
  [FORECAST_STATUS.PUBLISHED]: [FORECAST_STATUS.ARCHIVED],
  [FORECAST_STATUS.ARCHIVED]: [FORECAST_STATUS.PUBLISHED]
}

export const MONTHS_PER_QUARTER = 4

export const FORECAST_PERIOD_STATUS = {
  CURRENT: 'CURRENT',
  OUTDATED: 'OUTDATED',
  MISSING: 'MISSING'
} as const

export type ForecastPeriodStatus = (typeof FORECAST_PERIOD_STATUS)[keyof typeof FORECAST_PERIOD_STATUS]

export const FORECAST_LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 150,
  SLUG_MIN: 1,
  SLUG_MAX: 150,
  DESCRIPTION_MAX: 1000,
  QUARTER_MIN: 1,
  QUARTER_MAX: 3,
  YEAR_MIN: 2020,
  YEARS_AHEAD_MAX: 1,
  TOPICS_MAX: 100,
  QUESTIONS_PER_TOPIC_MIN: 1,
  QUESTIONS_PER_TOPIC_MAX: 20,
  CUE_CARDS_MAX: 100,
  PART3_PER_CUE_CARD_MIN: 1,
  PART3_PER_CUE_CARD_MAX: 20
} as const

export const FORECAST_MESSAGES = {
  NOT_FOUND: 'Forecast not found',
  NONE_ACTIVE: 'No active forecast is currently available',
  PERIOD_TAKEN: 'A forecast for this quarter and year already exists',
  STATUS_CHANGE: 'This status change is not allowed',
  PUBLISH_EMPTY: 'A forecast needs at least one question to be published',
  LAST_CONTENT: 'A published forecast keeps at least one question, archive it instead',
  DELETE_DRAFT_ONLY: 'Only a draft forecast can be deleted',
  EMPTY_IMPORT: 'Add at least one topic or cue card',
  DUPLICATE_TOPIC: 'This topic is already in the list',
  DUPLICATE_QUESTION: 'This question is already in the list',
  TOPIC_LINKED: 'A topic is already in this forecast',
  QUESTION_LINKED: 'A question is already in this forecast',
  TOO_MANY_TOPICS: 'This forecast would have too many topics',
  TOO_MANY_QUESTIONS: 'This forecast would have too many questions in one topic or cue card',
  NOT_ENOUGH_CONTENT: 'The current forecast does not have enough questions to build this test',
  TOPIC_LINK_NOT_FOUND: 'This topic is not in the forecast',
  QUESTIONS_NOT_IN_BANK: 'Some questions are not in the bank for this part or topic',
  QUESTION_NOT_FOUND: 'Forecast question not found',
  CUE_CARD_REQUIRED: 'Part 3 questions are listed for one cue card: send parentId',
  TOPIC_REQUIRED: 'A Part 1 question needs forecastTopicId',
  CUE_CARD_NOT_LINKED: 'Add the cue card to the forecast before its Part 3 questions'
} as const

export const FORECAST_QUESTIONS_PER_SCOPE_MAX = {
  [PART_KIND.ONE]: FORECAST_LIMITS.QUESTIONS_PER_TOPIC_MAX,
  [PART_KIND.TWO]: FORECAST_LIMITS.CUE_CARDS_MAX,
  [PART_KIND.THREE]: FORECAST_LIMITS.PART3_PER_CUE_CARD_MAX
} as const

export const latestForecastYear = () => new Date().getFullYear() + FORECAST_LIMITS.YEARS_AHEAD_MAX
