import { Response } from 'express'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { LearningPathService } from './learning-path.service'
import { PathProgressService } from './path-progress.service'
import { PathTestService } from './path-test.service'

@singleton()
export class LearningPathController {
  constructor(
    private readonly learningPathService: LearningPathService,
    private readonly pathProgressService: PathProgressService,
    private readonly pathTestService: PathTestService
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
    const test = await this.pathTestService.start(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, test, 'Start level test successfully')
  }

  public async finishSession(req: AuthenticatedRequest, res: Response) {
    const path = await this.learningPathService.finishSession(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, path, 'Finish session successfully')
  }

  public async swapTask(req: AuthenticatedRequest, res: Response) {
    const path = await this.learningPathService.swapTask(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, path, 'Swap question successfully')
  }

  public async saveReminder(req: AuthenticatedRequest, res: Response) {
    const path = await this.learningPathService.saveReminder(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, path, 'Save reminder successfully')
  }

  public async getReport(req: AuthenticatedRequest, res: Response) {
    const report = await this.learningPathService.getReport(req.user.id, req.validated.params.testId)
    return ResponseTransformer.success(res, report, 'Get stage report successfully')
  }

  public async getReview(req: AuthenticatedRequest, res: Response) {
    const items = await this.learningPathService.getReview(req.user.id, req.validated.query)
    return ResponseTransformer.page(res, items, 'Get questions to review successfully')
  }
}
