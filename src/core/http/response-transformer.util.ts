import { Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { getRequestId } from '~/core/context/request-context'
import { CursorPage, Page } from '~/core/persistence/list'
import { ApiResponse } from '../types/api-response.type'

export class ResponseTransformer {
  static success<T>(
    res: Response,
    data?: T,
    message = 'Success',
    statusCode: number = StatusCodes.OK
  ): Response<ApiResponse<T>> {
    return res.status(statusCode).json({
      success: true,
      message,
      data,
      requestId: getRequestId()
    })
  }

  static successNoData(
    res: Response,
    message = 'Action successful',
    statusCode: number = StatusCodes.OK
  ): Response<ApiResponse> {
    return res.status(statusCode).json({
      success: true,
      message,
      requestId: getRequestId()
    })
  }

  static page<T>(
    res: Response,
    page: Page<T> | CursorPage<T>,
    message = 'Get list successfully'
  ): Response<ApiResponse<T[]>> {
    return res.status(StatusCodes.OK).json({
      success: true,
      message,
      data: page.data,
      meta: page.meta,
      requestId: getRequestId()
    })
  }

  static error(
    res: Response,
    message: string,
    statusCode: number = StatusCodes.INTERNAL_SERVER_ERROR,
    errorCode?: string,
    errors?: Record<string, string>
  ): Response<ApiResponse> {
    return res.status(statusCode).json({
      success: false,
      message,
      errorCode,
      errors,
      requestId: getRequestId()
    })
  }
}
