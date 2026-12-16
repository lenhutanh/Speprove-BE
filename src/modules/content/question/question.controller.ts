import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { QuestionService } from './question.service'

@singleton()
export class QuestionController {
  constructor(private readonly questionService: QuestionService) {}

  public async createNew(req: Request, res: Response) {
    const question = await this.questionService.createNew(req.validated.body)
    return ResponseTransformer.success(res, question, 'Create question successfully', StatusCodes.CREATED)
  }

  public async update(req: Request, res: Response) {
    const question = await this.questionService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, question, 'Update question successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const question = await this.questionService.setStatus(req.validated.params.id, req.validated.body.status)
    return ResponseTransformer.success(res, question, 'Update question status successfully')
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
