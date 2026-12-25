import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { ThemeOverviewService } from './theme-overview.service'
import { ThemeService } from './theme.service'

@singleton()
export class ThemeController {
  constructor(
    private readonly themeService: ThemeService,
    private readonly themeOverviewService: ThemeOverviewService
  ) {}

  public async getList(_req: Request, res: Response) {
    const overview = await this.themeOverviewService.getOverview()
    return ResponseTransformer.success(res, overview, 'Get theme list successfully')
  }

  public async createNew(req: Request, res: Response) {
    const theme = await this.themeService.createNew(req.validated.body)
    return ResponseTransformer.success(res, theme, 'Create theme successfully', StatusCodes.CREATED)
  }

  public async update(req: Request, res: Response) {
    const theme = await this.themeService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, theme, 'Update theme successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const theme = await this.themeService.setStatus(req.validated.params.id, req.validated.body.status)
    return ResponseTransformer.success(res, theme, 'Update theme status successfully')
  }

  public async setOrder(req: Request, res: Response) {
    await this.themeService.setOrder(req.validated.body.ids)
    return ResponseTransformer.successNoData(res, 'Update theme order successfully')
  }
}
