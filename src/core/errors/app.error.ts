import { ErrorCode } from './error.constants'

export interface AppErrorOptions {
  errors?: Record<string, string>
  cause?: unknown
}

export class AppError extends Error {
  readonly code: string
  readonly statusCode: number
  readonly errors?: Record<string, string>

  constructor(error: ErrorCode, message?: string, options?: AppErrorOptions) {
    super(message ?? error.message, { cause: options?.cause })
    this.name = 'AppError'
    this.code = error.code
    this.statusCode = error.status
    this.errors = options?.errors
    Object.setPrototypeOf(this, new.target.prototype)
    Error.captureStackTrace(this, this.constructor)
  }
}
