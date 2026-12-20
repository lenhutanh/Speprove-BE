import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { VocabularyService } from './vocabulary.service'

@singleton()
export class VocabularyController {
  constructor(private readonly vocabularyService: VocabularyService) {}

  public async createNew(req: Request, res: Response) {
    const word = await this.vocabularyService.createNew(req.validated.body)
    return ResponseTransformer.success(res, word, 'Create vocabulary successfully', StatusCodes.CREATED)
  }

  public async getList(req: Request, res: Response) {
    const result = await this.vocabularyService.getList(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get vocabulary successfully')
  }

  public async getAll(req: Request, res: Response) {
    const result = await this.vocabularyService.getAll(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get all vocabulary successfully')
  }

  public async update(req: Request, res: Response) {
    const word = await this.vocabularyService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, word, 'Update vocabulary successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const word = await this.vocabularyService.setStatus(req.validated.params.id, req.validated.body.status)
    return ResponseTransformer.success(res, word, 'Update vocabulary status successfully')
  }

  public async remove(req: Request, res: Response) {
    await this.vocabularyService.remove(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Delete vocabulary successfully')
  }

  public async getById(req: Request, res: Response) {
    const word = await this.vocabularyService.getById(req.validated.params.id)
    return ResponseTransformer.success(res, word, 'Get vocabulary successfully')
  }

  public async getCounts(req: Request, res: Response) {
    const counts = await this.vocabularyService.getCounts(req.validated.query.questionIds)
    return ResponseTransformer.success(res, counts, 'Get vocabulary counts successfully')
  }

  public async getQuestions(req: Request, res: Response) {
    const result = await this.vocabularyService.getQuestions(req.validated.params.id, req.validated.query)
    return ResponseTransformer.page(res, result, 'Get questions of vocabulary successfully')
  }

  public async link(req: Request, res: Response) {
    const report = await this.vocabularyService.link(req.validated.body)
    return ResponseTransformer.success(res, report, 'Link vocabulary successfully')
  }

  public async unlink(req: Request, res: Response) {
    await this.vocabularyService.unlink(req.validated.params.id, req.validated.params.questionId)
    return ResponseTransformer.successNoData(res, 'Unlink vocabulary successfully')
  }

  public async importWords(req: AuthenticatedRequest, res: Response) {
    const report = await this.vocabularyService.importWords(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, report, 'Import vocabulary successfully', StatusCodes.CREATED)
  }

  public async getAudio(req: Request, res: Response) {
    const result = await this.vocabularyService.getAudio(req.validated.params.id, req.validated.query.voiceId)
    return ResponseTransformer.success(res, result, 'Get vocabulary audio successfully')
  }
}
