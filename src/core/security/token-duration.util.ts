import ms, { StringValue } from 'ms'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'

export const tokenLifeToMs = (life: StringValue | number | undefined, label: string): number => {
  if (typeof life === 'number') {
    return life * 1000
  }

  if (!life) {
    throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, `Missing ${label} duration`)
  }

  const durationMs = ms(life)

  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, `Invalid ${label} duration`)
  }

  return durationMs
}
