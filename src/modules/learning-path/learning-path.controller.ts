import { Response } from 'express'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { LearningPathService } from './learning-path.service'
import { PathProgressService } from './path-progress.service'

@singleton()
export class LearningPathController {
  constructor(
    private readonly learningPathService: LearningPathService,
    private readonly pathProgressService: PathProgressService
  ) {}

  public async getMine(req: AuthenticatedRequest, res: Response) {
    const path = await this.learningPathService.getMine(req.user.id)
    return ResponseTransformer.success(res, path, 'Get learning path successfully')
  }

  public async saveGoal(req: AuthenticatedRequest, res: Response) {
    const path = await this.learningPathService.saveGoal(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, path, 'Save learning goal successfully')
  }

  public async getPaceOptions(req: AuthenticatedRequest, res: Response) {
    const options = await this.learningPathService.getPaceOptions(req.validated.query)
    return ResponseTransformer.success(res, options, 'Get pace options successfully')
  }

  public async getProgress(req: AuthenticatedRequest, res: Response) {
    const progress = await this.pathProgressService.getProgress(req.user.id)
    return ResponseTransformer.success(res, progress, 'Get learning progress successfully')
  }

  public async getWeeks(req: AuthenticatedRequest, res: Response) {
    const weeks = await this.pathProgressService.getWeeks(req.user.id, req.validated.query)
    return ResponseTransformer.page(res, weeks, 'Get learning weeks successfully')
  }

  public async startTest(req: AuthenticatedRequest, res: Response) {
    const test = await this.learningPathService.startTest(req.user.id)
    return ResponseTransformer.success(res, test, 'Start level test successfully')
  }

  public async completeTask(req: AuthenticatedRequest, res: Response) {
    const path = await this.learningPathService.completeTask(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, path, 'Complete task successfully')
  }
}
