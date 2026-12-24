import { singleton } from 'tsyringe'
import { ForecastQuestionService } from './forecast-question.service'
import { Request, Response } from 'express'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { isForecastAdmin } from '../forecast/forecast.util'

@singleton()
export class ForecastQuestionController {
  constructor(private readonly forecastQuestionService: ForecastQuestionService) {}

  public async getList(req: Request, res: Response) {
    const result = await this.forecastQuestionService.getList(req.validated.query, isForecastAdmin(req.user))
    return ResponseTransformer.page(res, result, 'Get questions by forecast topic')
  }

  public async getDetails(req: Request, res: Response) {
    const forecastQuestion = await this.forecastQuestionService.getReadableDetails(
      req.validated.params.id,
      isForecastAdmin(req.user)
    )
    return ResponseTransformer.success(res, forecastQuestion, 'Get forecast question details successfully')
  }

  public async importQuestions(req: Request, res: Response) {
    await this.forecastQuestionService.importQuestions(req.validated.body)
    return ResponseTransformer.successNoData(res, 'Questions added successfully')
  }

  public async removeTopic(req: Request, res: Response) {
    const report = await this.forecastQuestionService.removeTopic(req.validated.params.id)
    return ResponseTransformer.success(res, report, 'Topic removed from the forecast')
  }

  public async removeQuestion(req: Request, res: Response) {
    const report = await this.forecastQuestionService.removeQuestion(req.validated.params.id)
    return ResponseTransformer.success(res, report, 'Question removed from the forecast')
  }
}
