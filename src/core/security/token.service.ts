import { singleton } from 'tsyringe'
import jwt from 'jsonwebtoken'
import { ITokenService } from '~/core/security/token.service.interface'
import { TOKEN_TYPE, TokenPayload } from '~/core/security/token-payload.type'
import { env } from '~/config/env.config'
import crypto from 'crypto'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { AppError } from '~/core/errors/app.error'

@singleton()
export class TokenService implements ITokenService {
  generateAccessToken(payload: TokenPayload): string {
    return jwt.sign({ ...payload, type: TOKEN_TYPE.ACCESS }, env.ACCESS_TOKEN_SECRET_SIGNATURE, {
      expiresIn: env.ACCESS_TOKEN_LIFE
    })
  }

  generateRefreshToken(payload: TokenPayload): string {
    return jwt.sign({ ...payload, type: TOKEN_TYPE.REFRESH }, env.REFRESH_TOKEN_SECRET_SIGNATURE, {
      expiresIn: env.REFRESH_TOKEN_LIFE
    })
  }

  verifyAccessToken(token: string): TokenPayload {
    try {
      const payload = jwt.verify(token, env.ACCESS_TOKEN_SECRET_SIGNATURE) as TokenPayload
      if (payload.type !== TOKEN_TYPE.ACCESS) {
        throw new AppError(ERROR_CODES.INVALID_TOKEN, 'Invalid access token type')
      }
      return payload
    } catch (error: any) {
      if (error.name === 'TokenExpiredError') {
        throw new AppError(ERROR_CODES.TOKEN_EXPIRED, 'Access token expired')
      }
      throw new AppError(ERROR_CODES.INVALID_TOKEN, 'Invalid access token')
    }
  }

  verifyRefreshToken(token: string): TokenPayload {
    try {
      const payload = jwt.verify(token, env.REFRESH_TOKEN_SECRET_SIGNATURE) as TokenPayload
      if (payload.type !== TOKEN_TYPE.REFRESH) {
        throw new AppError(ERROR_CODES.INVALID_TOKEN, 'Invalid refresh token type')
      }
      return payload
    } catch (error: any) {
      if (error.name === 'TokenExpiredError') {
        throw new AppError(ERROR_CODES.SESSION_EXPIRED, 'Refresh token expired')
      }
      throw new AppError(ERROR_CODES.INVALID_TOKEN, 'Invalid refresh token')
    }
  }

  hashToken(token: string): string {
    try {
      return crypto.createHash('sha256').update(token).digest('hex')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error hashing token'
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, `Token hashing failed: ${message}`)
    }
  }
}
