import { CorsOptions } from 'cors'
import { env } from '~/config/env.config'
import { AppError } from '../core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'

export const corsOptions: CorsOptions = {
  origin: function (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
    // Allow direct navigation, server-to-server requests, Postman, and OAuth redirects.
    if (!origin) {
      return callback(null, true)
    }

    if (env.CORS_ORIGINS.includes(origin)) {
      return callback(null, true)
    }

    return callback(new AppError(ERROR_CODES.FORBIDDEN, `${origin} not allowed by our CORS Policy.`))
  },

  credentials: true,
  optionsSuccessStatus: 200
}
