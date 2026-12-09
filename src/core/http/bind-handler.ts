import { NextFunction, Request, RequestHandler, Response } from 'express'
import { container, InjectionToken } from 'tsyringe'
import { AppError } from '../errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>): RequestHandler => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

type ControllerMethod = (req: any, res: Response, next: NextFunction) => Promise<any>

export const bindHandler = <T>(
  controllerToken: InjectionToken<T>,
  methodName: { [K in keyof T]: T[K] extends ControllerMethod ? K : never }[keyof T]
): RequestHandler => {
  return asyncHandler(async (req, res, next) => {
    const controller = container.resolve(controllerToken)

    const method = controller[methodName] as unknown as ControllerMethod

    if (typeof method !== 'function') {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, `Method ${String(methodName)} is not defined in controller`)
    }

    return await method.call(controller, req, res, next)
  })
}
