import { NextFunction, Request, Response } from 'express'
import { container } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { RateLimiterService } from '~/core/rate-limiter/rate-limiter.service'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'

export type RateLimitKeyBuilder = (req: Request) => string

export const rateLimitMiddleware = (
  limit: number,
  windowMs: number,
  actionName: string,
  isStrict = false,
  message?: string,
  keyBuilder?: RateLimitKeyBuilder
) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limiter = container.resolve(RateLimiterService)
      const identifier = keyBuilder ? keyBuilder(req) : (req.user as any)?.id || req.ip || 'anonymous'
      const key = `${actionName}:${identifier}`

      const { allowed, remaining, retryAfter } = isStrict
        ? await limiter.isAllowedStrict(key, limit, windowMs)
        : await limiter.isAllowedFast(key, limit, windowMs)

      res.setHeader('X-RateLimit-Limit', limit)
      res.setHeader('X-RateLimit-Remaining', remaining)

      if (retryAfter) {
        res.setHeader('Retry-After', retryAfter)
      }

      if (!allowed) {
        const errorMsg = message || 'Too many requests, please try again later.'
        return next(new AppError(ERROR_CODES.TOO_MANY_REQUESTS, errorMsg))
      }

      next()
    } catch (err) {
      logger.error(`[RateLimit] Error on ${actionName}:`, err)
      next()
    }
  }
}
