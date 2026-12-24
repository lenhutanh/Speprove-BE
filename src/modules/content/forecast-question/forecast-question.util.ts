import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { FORECAST_MESSAGES, FORECAST_QUESTIONS_PER_SCOPE_MAX } from '../forecast/forecast.constants'
import { PART_KIND } from '../question/question.constants'
import type { NewForecastQuestion, OrderScopes } from './forecast-question.type'

const scopeOf = ({ part, forecastTopicId, parentId }: NewForecastQuestion): string => {
  if (part === PART_KIND.TWO) return ''
  return (part === PART_KIND.ONE ? forecastTopicId : parentId) ?? ''
}

/** Numbers new links after the ones their topic or cue card already has. */
export const appendInOrder = (links: NewForecastQuestion[], existing: OrderScopes) => {
  const scopes = new Map(existing)
  return links.map((link) => {
    const { count, lastOrder } = scopes.get(scopeOf(link)) ?? { count: 0, lastOrder: 0 }
    if (count >= FORECAST_QUESTIONS_PER_SCOPE_MAX[link.part]) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.TOO_MANY_QUESTIONS)
    }
    scopes.set(scopeOf(link), { count: count + 1, lastOrder: lastOrder + 1 })
    return { ...link, order: lastOrder + 1 }
  })
}
