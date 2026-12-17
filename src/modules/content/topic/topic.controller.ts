import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { TopicService } from './topic.service'
import { singleton } from 'tsyringe'

@singleton()
export class TopicController {
  constructor(private readonly topicService: TopicService) {}

  public async createNew(req: Request, res: Response) {
    const topic = await this.topicService.createNew(req.validated.body)
    return ResponseTransformer.success(res, topic, 'Create topic successfully', StatusCodes.CREATED)
  }

  public async importNames(req: AuthenticatedRequest, res: Response) {
    const report = await this.topicService.importNames(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, report, 'Import topics successfully', StatusCodes.CREATED)
  }

  public async update(req: Request, res: Response) {
    const topic = await this.topicService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, topic, 'Update topic successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const topic = await this.topicService.setStatus(req.validated.params.id, req.validated.body.status)
    return ResponseTransformer.success(res, topic, 'Update topic status successfully')
  }

  public async deleteDraft(req: Request, res: Response) {
    await this.topicService.deleteDraft(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Delete draft topic successfully')
  }

  public async getById(req: Request, res: Response) {
    const topic = await this.topicService.getById(req.validated.params.id)
    return ResponseTransformer.success(res, topic, 'Get topic successfully')
  }

  public async getList(req: Request, res: Response) {
    const result = await this.topicService.getList(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get topic list successfully')
  }
}
