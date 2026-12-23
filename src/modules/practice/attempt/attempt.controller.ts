import { Request, Response } from 'express'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { AttemptService } from './attempt.service'
import { AttemptStatsService } from './attempt-stats.service'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { singleton } from 'tsyringe'
import { PracticeSummaryService } from './practice-summary.service'
import { idempotencyKeySchema } from './attempt.validation'

@singleton()
export class AttemptController {
  constructor(
    private readonly attemptService: AttemptService,
    private readonly attemptStatsService: AttemptStatsService,
    private readonly practiceSummaryService: PracticeSummaryService
  ) {}

  public async createNew(req: AuthenticatedRequest, res: Response) {
    const header = req.header('Idempotency-Key')
    const key = header === undefined ? undefined : idempotencyKeySchema.parse(header)
    const { attempt } = await this.attemptService.submit(req.user.id, req.validated.body, key)
    return ResponseTransformer.success(res, attempt, 'Create attempt successfully')
  }

  public async getPracticeSummary(req: AuthenticatedRequest, res: Response) {
    const summary = await this.practiceSummaryService.getSummary(req.user.id, req.validated.query)
    return ResponseTransformer.success(res, summary, 'Get practice summary successfully')
  }

  public async getStats(req: AuthenticatedRequest, res: Response) {
    const stats = await this.attemptStatsService.getStats(req.validated.query.days)
    return ResponseTransformer.success(res, stats, 'Get attempt stats successfully')
  }

  public async getOverview(req: AuthenticatedRequest, res: Response) {
    const overview = await this.attemptStatsService.getOverview(req.validated.query.forecastId)
    return ResponseTransformer.success(res, overview, 'Get learner overview successfully')
  }

  public async getContentStats(req: AuthenticatedRequest, res: Response) {
    const stats = await this.attemptStatsService.getContentStats(req.validated.query)
    return ResponseTransformer.success(res, stats, 'Get content stats successfully')
  }

  public async getDetails(req: AuthenticatedRequest, res: Response) {
    const attempt = await this.attemptService.getDetails(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, attempt, 'Get attempt details successfully')
  }

  public async getList(req: AuthenticatedRequest, res: Response) {
    const result = await this.attemptService.listPracticeHistory(req.user.id, req.validated.query)
    return ResponseTransformer.page(res, result, 'Get attempt list successfully')
  }

  public async getLeaderboard(req: Request, res: Response) {
    const result = await this.attemptService.getTopAttemptsByQuestion(req.validated.query)
    return ResponseTransformer.success(res, result, 'Get top attempts by question successfully')
  }

  public async toggleShare(req: AuthenticatedRequest, res: Response) {
    const { id } = req.validated.params
    const { isPublic } = req.validated.body
    const attempt = await this.attemptService.toggleShareStatus(req.user.id, id, isPublic)
    const message = isPublic ? 'Attempt is now public' : 'Attempt is now private'
    return ResponseTransformer.success(res, attempt, message)
  }

  public async getWordAudio(req: AuthenticatedRequest, res: Response) {
    const result = await this.attemptService.getWordAudio(req.user.id, req.validated.params.id, req.validated.query)
    return ResponseTransformer.success(res, result, 'Get word audio successfully')
  }
}
