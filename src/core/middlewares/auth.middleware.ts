import { NextFunction, Request, Response } from 'express'
import { ITokenService } from '../security/token.service.interface'
import { registerRoutePermissions } from '../security/route-permission.registry'
import { TOKENS } from '../di/di.constants'
import { container, inject, singleton } from 'tsyringe'
import { ERROR_CODES } from '../errors/error.constants'
import { AppError } from '../errors/app.error'
import { logger } from '~/core/logging/logger'
import { setActorId } from '~/core/context/request-context'

@singleton()
export class AuthMiddleware {
  constructor(@inject(TOKENS.ITokenService) private readonly tokenService: ITokenService) {}

  isAuthorized = async (req: Request, _res: Response, next: NextFunction) => {
    const clientAccessToken = req.cookies?.accessToken || req.headers.authorization?.split(' ')[1]
    if (!clientAccessToken) {
      return next(new AppError(ERROR_CODES.TOKEN_MISSING, 'Token not found'))
    }
    try {
      req.user = this.tokenService.verifyAccessToken(clientAccessToken)
      setActorId(req.user.id)
      next()
    } catch (error) {
      next(error)
    }
  }

  isAuthorizedOptional = async (req: Request, _res: Response, next: NextFunction) => {
    const clientAccessToken = req.cookies?.accessToken || req.headers.authorization?.split(' ')[1]
    if (clientAccessToken) {
      try {
        req.user = this.tokenService.verifyAccessToken(clientAccessToken)
        setActorId(req.user.id)
      } catch {
        logger.debug('Optional Auth: Invalid token, proceeding as guest')
      }
    }
    next()
  }

  hasPermission = (requiredPermissions: string | string[]) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      try {
        if (req.user?.isSuperAdmin) {
          return next()
        }

        const userPermissions = req.user?.permissions || []
        const required = Array.isArray(requiredPermissions) ? requiredPermissions : [requiredPermissions]

        const hasAll = required.every((p) => {
          const [resource, action, scope] = p.split(':')

          return userPermissions.some((up) => {
            const [uResource, uAction, uScope] = up.split(':')

            if (uResource !== resource || uAction !== action) return false

            if (scope) {
              return uScope === scope || uScope === 'ALL'
            }
            return true
          })
        })

        if (!hasAll) {
          return next(new AppError(ERROR_CODES.PERMISSION_DENIED, 'Permission denied'))
        }

        next()
      } catch (error) {
        next(error)
      }
    }
  }
}

/** Resolves AuthMiddleware per request, so route files do not need the DI container at import time. */
export const authMiddleware = {
  isAuthorized: (req: Request, res: Response, next: NextFunction) =>
    container.resolve(AuthMiddleware).isAuthorized(req, res, next),
  isAuthorizedOptional: (req: Request, res: Response, next: NextFunction) =>
    container.resolve(AuthMiddleware).isAuthorizedOptional(req, res, next),
  hasPermission: (requiredPermissions: string | string[]) => {
    registerRoutePermissions([requiredPermissions].flat())
    return (req: Request, res: Response, next: NextFunction) =>
      container.resolve(AuthMiddleware).hasPermission(requiredPermissions)(req, res, next)
  }
}
