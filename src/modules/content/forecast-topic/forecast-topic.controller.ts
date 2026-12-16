import { singleton } from 'tsyringe'
import { ForecastTopicService } from './forecast-topic.service'
import { Request, Response } from 'express'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { isForecastAdmin } from '../forecast/forecast.util'

@singleton()
export class ForecastTopicController {
  constructor(private readonly forecastTopicService: ForecastTopicService) {}

  public async getList(req: Request, res: Response) {
    const result = await this.forecastTopicService.getList(req.validated.query, isForecastAdmin(req.user))
    return ResponseTransformer.page(res, result, 'Get topics by forecast successfully')
  }

  public async getDetails(req: Request, res: Response) {
    const forecastTopic = await this.forecastTopicService.getDetails(req.validated.params.id, isForecastAdmin(req.user))
    return ResponseTransformer.success(res, forecastTopic, 'Get forecast topic details successfully')
  }
}
