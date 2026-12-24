import { singleton } from 'tsyringe'
import { MockTestService } from './mock-test.service'
import { MockTestStatsService } from './mock-test-stats.service'
import { Response } from 'express'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'

@singleton()
export class MockTestController {
  constructor(
    private readonly mockTestService: MockTestService,
    private readonly mockTestStatsService: MockTestStatsService
  ) {}

  public async createNew(req: AuthenticatedRequest, res: Response) {
    const mockTest = await this.mockTestService.create(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, mockTest, 'Create mock test successfully')
  }

  public async getStats(req: AuthenticatedRequest, res: Response) {
    const stats = await this.mockTestStatsService.getStats(req.validated.query.forecastId)
    return ResponseTransformer.success(res, stats, 'Get mock test stats successfully')
  }

  public async getActiveSession(req: AuthenticatedRequest, res: Response) {
    const mockTest = await this.mockTestService.getActiveSession(req.user.id)
    return ResponseTransformer.success(res, mockTest, 'Get active mock test successfully')
  }

  public async getCurrentQuestion(req: AuthenticatedRequest, res: Response) {
    const result = await this.mockTestService.getCurrentQuestion(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, result, 'Get current question successfully')
  }

  public async saveNote(req: AuthenticatedRequest, res: Response) {
    await this.mockTestService.saveNote(req.user.id, req.validated.params.id, req.validated.body)
    return ResponseTransformer.successNoData(res, 'Save note successfully')
  }

  public async getList(req: AuthenticatedRequest, res: Response) {
    const result = await this.mockTestService.getList(req.user.id, req.validated.query)
    return ResponseTransformer.page(res, result, 'Get mock test list successfully')
  }

  public async getDetails(req: AuthenticatedRequest, res: Response) {
    const result = await this.mockTestService.getDetails(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, result, 'Get mock test details successfully')
  }
}
