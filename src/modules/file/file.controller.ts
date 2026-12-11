import { Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { FILE_HTTP_HEADERS } from './file.constants'
import { FileService } from './file.service'
import { InitUploadInput } from './file.validation'

@singleton()
export class FileController {
  constructor(private readonly fileService: FileService) {}

  public async initUpload(req: AuthenticatedRequest, res: Response) {
    const body = req.validated.body as InitUploadInput
    const result = await this.fileService.initUpload(req.user.id, body)
    res.setHeader('Cache-Control', FILE_HTTP_HEADERS.CACHE_CONTROL_NO_STORE)
    return ResponseTransformer.success(res, result, 'Upload initialized successfully', StatusCodes.CREATED)
  }

  public async completeUpload(req: AuthenticatedRequest, res: Response) {
    const { id } = req.validated.params as { id: string }
    const result = await this.fileService.completeUpload(req.user.id, id)
    res.setHeader('Cache-Control', FILE_HTTP_HEADERS.CACHE_CONTROL_NO_STORE)
    return ResponseTransformer.success(res, result, 'Upload completed successfully')
  }

  public async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.validated.params as { id: string }
    const result = await this.fileService.getById(req.user.id, id)
    res.setHeader('Cache-Control', FILE_HTTP_HEADERS.CACHE_CONTROL_NO_STORE)
    return ResponseTransformer.success(res, result, 'File retrieved successfully')
  }
}
