import { Request, Response, NextFunction } from 'express'
import { ZodType } from 'zod'
import { logger } from '~/core/logging/logger'

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH'])

export const validateMiddleware = (schema: ZodType) => {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const rawBodyKeys =
        WRITE_METHODS.has(req.method) && req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? Object.keys(req.body as Record<string, unknown>)
          : []

      const parsed = (await schema.parseAsync({
        body: req.body,
        params: req.params,
        query: req.query
      })) as { body?: unknown; params?: unknown; query?: unknown }

      if (rawBodyKeys.length > 0 && parsed.body && typeof parsed.body === 'object' && !Array.isArray(parsed.body)) {
        const kept = new Set(Object.keys(parsed.body as Record<string, unknown>))
        const stripped = rawBodyKeys.filter((key) => !kept.has(key))
        if (stripped.length > 0) {
          logger.warn('Stripped unknown request body keys', {
            method: req.method,
            path: req.originalUrl.split('?')[0],
            keys: stripped
          })
        }
      }

      req.validated = parsed

      next()
    } catch (err) {
      next(err)
    }
  }
}
