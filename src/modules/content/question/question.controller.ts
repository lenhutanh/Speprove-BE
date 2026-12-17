import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { QuestionService } from './question.service'

@singleton()
export class QuestionController {
  constructor(private readonly questionService: QuestionService) {}

  public async createNew(req: Request, res: Response) {
    const question = await this.questionService.createNew(req.validated.body)
    return ResponseTransformer.success(res, question, 'Create question successfully', StatusCodes.CREATED)
  }

  public async importContents(req: AuthenticatedRequest, res: Response) {
    const report = await this.questionService.importContents(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, report, 'Import questions successfully', StatusCodes.CREATED)
  }

  public async activateDrafts(req: Request, res: Response) {
    const report = await this.questionService.activateDrafts(req.validated.body)
    return ResponseTransformer.success(res, report, 'Activate draft questions successfully')
  }

  public async update(req: Request, res: Response) {
    const question = await this.questionService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, question, 'Update question successfully')
  }

  public async deleteDraft(req: Request, res: Response) {
    await this.questionService.deleteDraft(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Delete draft question successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const question = await this.questionService.setStatus(req.validated.params.id, req.validated.body.status)
    return ResponseTransformer.success(res, question, 'Update question status successfully')
  }

  public async getById(req: Request, res: Response) {
    const question = await this.questionService.getById(req.validated.params.id)
    return ResponseTransformer.success(res, question, 'Get question successfully')
  }

  public async getList(req: Request, res: Response) {
    const result = await this.questionService.getList(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get question list successfully')
  }

  public async getQuestionAudio(req: Request, res: Response) {
    const result = await this.questionService.getQuestionAudio(req.validated.params.id, req.validated.query.voiceId)
    return ResponseTransformer.success(res, result, 'Get question audio successfully')
  }
}
