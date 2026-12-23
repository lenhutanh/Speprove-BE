import { Request, Response } from 'express'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { StatusCodes } from 'http-status-codes'
import { ForecastService } from '~/modules/content/forecast/forecast.service'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { injectable } from 'tsyringe'
import { ForecastTopicService } from '../forecast-topic/forecast-topic.service'
import { isForecastAdmin } from './forecast.util'

@injectable()
export class ForecastController {
  constructor(
    private readonly forecastService: ForecastService,
    private readonly forecastTopicService: ForecastTopicService
  ) {}

  public async createNew(req: AuthenticatedRequest, res: Response) {
    const forecast = await this.forecastService.createNew(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, forecast, 'Create forecast successfully', StatusCodes.CREATED)
  }

  public async getDetails(req: Request, res: Response) {
    const forecast = await this.forecastService.getDetails(req.validated.params.id, isForecastAdmin(req.user))
    return ResponseTransformer.success(res, forecast, 'Get forecast details successfully')
  }

  public async getList(req: Request, res: Response) {
    const result = await this.forecastService.getList(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get forecast list successfully')
  }

  public async getPeriodStatus(_req: Request, res: Response) {
    const status = await this.forecastService.getPeriodStatus()
    return ResponseTransformer.success(res, status, 'Get forecast period status successfully')
  }

  public async importTopics(req: Request, res: Response) {
    await this.forecastTopicService.importTopics(req.validated.params.id, req.validated.body.topics)
    return ResponseTransformer.successNoData(res, 'Topics added successfully')
  }

  public async importForecast(req: Request, res: Response) {
    const result = await this.forecastService.importForecast(req.validated.body)
    return ResponseTransformer.success(res, result, 'Forecast imported successfully', StatusCodes.CREATED)
  }

  public async update(req: AuthenticatedRequest, res: Response) {
    const forecast = await this.forecastService.update(req.user.id, req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, forecast, 'Forecast updated successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const forecast = await this.forecastService.setStatus(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, forecast, 'Forecast status updated successfully')
  }

  public async delete(req: Request, res: Response) {
    await this.forecastService.delete(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Forecast deleted successfully')
  }

  public async listAll(req: Request, res: Response) {
    const result = await this.forecastService.listAll(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get all forecasts successfully')
  }
}
