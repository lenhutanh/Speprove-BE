import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { VoiceService } from './voice.service'

@singleton()
export class VoiceController {
  constructor(private readonly voiceService: VoiceService) {}

  public async createNew(req: Request, res: Response) {
    const voice = await this.voiceService.createNew(req.validated.body)
    return ResponseTransformer.success(res, voice, 'Created voice successfully', StatusCodes.CREATED)
  }

  public async update(req: Request, res: Response) {
    const voice = await this.voiceService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, voice, 'Updated voice successfully')
  }

  public async deleteDraft(req: Request, res: Response) {
    await this.voiceService.deleteDraft(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Deleted draft voice successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const voice = await this.voiceService.setStatus(req.validated.params.id, req.validated.body.status)
    return ResponseTransformer.success(res, voice, 'Updated voice status successfully')
  }

  public async setDefault(req: Request, res: Response) {
    const voice = await this.voiceService.setDefault(req.validated.params.id)
    return ResponseTransformer.success(res, voice, 'Set default voice successfully')
  }

  public async listAll(req: Request, res: Response) {
    const voices = await this.voiceService.listAll(req.validated.query)
    return ResponseTransformer.success(res, voices, 'Get all voices successfully')
  }

  public async listEngineVoices(_req: Request, res: Response) {
    const voices = await this.voiceService.listEngineVoices()
    return ResponseTransformer.success(res, voices, 'Get engine voices successfully')
  }

  public async getDefault(_req: Request, res: Response) {
    const voice = await this.voiceService.getDefault()
    return ResponseTransformer.success(res, voice, 'Get default voice successfully')
  }

  public async getList(_req: Request, res: Response) {
    const voices = await this.voiceService.getList()
    return ResponseTransformer.success(res, voices, 'Get voice list successfully')
  }

  public async getSampleAudio(req: Request, res: Response) {
    const result = await this.voiceService.getSampleAudio(req.validated.params.id)
    return ResponseTransformer.success(res, result, 'Get voice sample audio successfully')
  }
}
