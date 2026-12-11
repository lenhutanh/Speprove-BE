import { Request, Response, NextFunction } from 'express'
import { StatusCodes } from 'http-status-codes'
import { ZodError } from 'zod'
import { ERROR_CODES } from '../errors/error.constants'
import { ResponseTransformer } from '../http/response-transformer.util'
import { AppError } from '../errors/app.error'
import { BrokenCircuitError, TaskCancelledError } from '../resilience/resilience.client'
import { logger } from '~/core/logging/logger'

const TRANSIENT_DB_ERRORS = new Set(['MongoNetworkError', 'MongoServerSelectionError', 'MongoNetworkTimeoutError'])

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function duplicateMessage(record: Record<string, unknown>): string {
  const keyPattern = asRecord(record.keyPattern)
  const fields = keyPattern ? Object.keys(keyPattern) : []
  return fields.length > 0 ? `${fields.join(', ')} already exists` : ERROR_CODES.DUPLICATE_ENTRY.message
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err

  if (err instanceof BrokenCircuitError || err instanceof TaskCancelledError) {
    return new AppError(ERROR_CODES.SERVICE_UNAVAILABLE, undefined, { cause: err })
  }

  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of err.issues) {
      const isReqObject = ['body', 'query', 'params'].includes(String(issue.path[0]))
      const cleanPath = isReqObject ? issue.path.slice(1).join('.') : issue.path.join('.')
      fieldErrors[cleanPath] = issue.message
    }
    return new AppError(ERROR_CODES.VALIDATION_ERROR, 'Validation failed', { errors: fieldErrors })
  }

  const record = asRecord(err)
  if (record) {
    if (record.type === 'entity.parse.failed') {
      return new AppError(ERROR_CODES.BAD_REQUEST, 'Malformed JSON body')
    }
    if (record.type === 'entity.too.large') {
      return new AppError(ERROR_CODES.PAYLOAD_TOO_LARGE)
    }
    if (record.code === 11000) {
      return new AppError(ERROR_CODES.DUPLICATE_ENTRY, duplicateMessage(record))
    }
    if (record.code === 50 || (typeof record.name === 'string' && TRANSIENT_DB_ERRORS.has(record.name))) {
      return new AppError(ERROR_CODES.SERVICE_UNAVAILABLE, undefined, { cause: err })
    }
  }

  return new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, undefined, { cause: err })
}

export const errorMiddleware = (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const appError = toAppError(err)

  if (appError.statusCode >= StatusCodes.INTERNAL_SERVER_ERROR) {
    logger.error('Request failed', appError)
  } else {
    logger.warn('Request rejected', {
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: appError.statusCode,
      code: appError.code,
      message: appError.message
    })
  }

  const clientMessage =
    appError.statusCode === StatusCodes.INTERNAL_SERVER_ERROR
      ? ERROR_CODES.INTERNAL_SERVER_ERROR.message
      : appError.message

  return ResponseTransformer.error(res, clientMessage, appError.statusCode, appError.code, appError.errors)
}
