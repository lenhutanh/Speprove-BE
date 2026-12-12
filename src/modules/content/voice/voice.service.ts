import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Entity } from '~/core/persistence/entity.util'
import { STATUS } from '~/core/persistence/status.constants'
import { TTSAudioOptions, TTSAudioRequest, TTSAudioResult, TTSService } from '~/modules/tts/public'
import { VoiceResponseDto } from './voice.dto'
import { VoiceMapper } from './voice.mapper'
import type { VoiceType } from './voice.model'
import { IVoiceRepository } from './voice.repository.interface'
import { CreateVoiceBodyType, UpdateVoiceBodyType } from './voice.type'
import { VOICE_SAMPLE_TEXT } from './voice.constants'
import { VOICE_LIST } from './voice.validation'

@singleton()
export class VoiceService {
  constructor(
    @inject(TOKENS.IVoiceRepository) private readonly voiceRepository: IVoiceRepository,
    private readonly voiceMapper: VoiceMapper,
    private readonly ttsService: TTSService
  ) {}

  public async createNew(data: CreateVoiceBodyType) {
    const locale = data.voiceCode.split('-').slice(0, 2).join('-')
    return await this.voiceRepository.create({ ...data, locale })
  }

  public async update(id: string, data: UpdateVoiceBodyType) {
    const existingVoice = await this.voiceRepository.findById(id)
    if (!existingVoice) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice not found')
    }

    if (existingVoice.status !== STATUS.PENDING) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot update. Voice is not pending.')
    }

    const updateData: any = { ...data }

    if (data?.voiceCode) {
      updateData.locale = data.voiceCode.split('-').slice(0, 2).join('-')
    }

    return await this.voiceRepository.updateById(id, updateData)
  }

  public async getList(): Promise<VoiceResponseDto[]> {
    const voices = await this.voiceRepository.listAll(VOICE_LIST, { status: STATUS.ACTIVE })
    return await this.toResponsesWithSamples(voices)
  }

  public async activate(id: string) {
    const voice = await this.voiceRepository.findById(id)

    if (!voice) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice not found')
    }

    if (voice.status !== STATUS.PENDING) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot activate')
    }

    return this.voiceRepository.updateById(id, { status: STATUS.ACTIVE })
  }

  public async getDefault(): Promise<VoiceResponseDto> {
    const voice = await this.voiceRepository.findOne({ isDefault: true, status: STATUS.ACTIVE })
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, 'Default voice not found')
    const [response] = await this.toResponsesWithSamples([voice])
    return response
  }

  public async getRandomVoice() {
    const voice = await this.voiceRepository.getRandom()
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, 'Not found any voice')
    return voice
  }

  public async findById(id: string) {
    const voice = await this.voiceRepository.findById(id)
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice not found')
    return voice
  }

  public async getSampleAudio(id: string): Promise<{ audioUrl: string }> {
    const voice = await this.voiceRepository.findById(id)
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice not found')
    if (voice.status !== STATUS.ACTIVE) throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice is not active')

    const { audioUrl } = await this.ttsService.getOrCreateAudio(toAudioRequest(voice, VOICE_SAMPLE_TEXT))
    return { audioUrl }
  }

  public async getAudio(voiceId: string, text: string): Promise<TTSAudioResult> {
    const [audio] = await this.getAudios(voiceId, [text])
    return audio!
  }

  public async getAudios(
    voiceId: string,
    texts: string[],
    options?: TTSAudioOptions
  ): Promise<(TTSAudioResult | null)[]> {
    const voice = await this.findActiveById(voiceId)
    return await this.ttsService.getOrCreateAudios(
      texts.map((text) => toAudioRequest(voice, text)),
      options
    )
  }

  public async findActiveById(id: string) {
    const voice = await this.voiceRepository.findOne({ _id: id, status: STATUS.ACTIVE })
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, 'Active voice not found')
    return voice
  }

  private async toResponsesWithSamples(voices: Entity<VoiceType>[]): Promise<VoiceResponseDto[]> {
    const samples = await this.ttsService.findAudios(voices.map((voice) => toAudioRequest(voice, VOICE_SAMPLE_TEXT)))
    return voices.map((voice, index) => this.voiceMapper.toResponse(voice, samples[index]?.audioUrl))
  }
}

const toAudioRequest = (voice: Entity<VoiceType>, text: string): TTSAudioRequest => ({
  text,
  voiceCode: voice.voiceCode,
  speed: voice.speed,
  pitch: voice.pitch ?? 0
})
