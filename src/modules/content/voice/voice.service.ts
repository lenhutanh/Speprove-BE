import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Entity } from '~/core/persistence/entity.util'
import { CONTENT_STATUS_MESSAGES } from '../content-status.constants'
import { assertCanChangeStatus } from '../content-status.util'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { ProviderVoice, TTSAudioOptions, TTSAudioRequest, TTSAudioResult, TTSService } from '~/modules/tts/public'
import {
  VOICE_DEFAULTS,
  VOICE_ENGINE_LOCALE_PREFIX,
  VOICE_CODE_RULE,
  VOICE_MESSAGES,
  VOICE_SAMPLE_TEXT,
  VOICE_STATUS,
  VoiceStatus
} from './voice.constants'
import { EngineVoiceResponseDto, PublicVoiceResponseDto, VoiceResponseDto } from './voice.dto'
import { VoiceMapper } from './voice.mapper'
import type { VoiceType } from './voice.model'
import { IVoiceRepository } from './voice.repository.interface'
import { CreateVoiceBodyType, UpdateVoiceBodyType, VoiceListQueryType } from './voice.type'
import { VOICE_ADMIN_LIST, VOICE_LIST, voiceNameSchema } from './voice.validation'
import { VOICE_TOKENS } from '~/modules/content/voice/voice.constants'

type VoiceSound = Pick<TTSAudioRequest, 'voiceCode' | 'speed' | 'pitch'>

const toAudioRequest = (voice: VoiceSound, text: string): TTSAudioRequest => ({
  text,
  voiceCode: voice.voiceCode,
  speed: voice.speed,
  pitch: voice.pitch
})

const isOffered = (voice: ProviderVoice) =>
  voice.locale.startsWith(VOICE_ENGINE_LOCALE_PREFIX) && VOICE_CODE_RULE.test(voice.voiceCode)

const byLocaleThenName = (a: ProviderVoice, b: ProviderVoice) =>
  a.locale.localeCompare(b.locale) || a.name.localeCompare(b.name)

@singleton()
export class VoiceService {
  constructor(
    @inject(VOICE_TOKENS.IVoiceRepository) private readonly voiceRepository: IVoiceRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly voiceMapper: VoiceMapper,
    private readonly ttsService: TTSService
  ) {}

  public async listEngineVoices(): Promise<EngineVoiceResponseDto[]> {
    const [offered, catalog] = await Promise.all([this.listOfferedVoices(), this.voiceRepository.listAll(VOICE_LIST)])
    const inCatalog = new Set(catalog.map((voice) => voice.voiceCode))
    return offered
      .sort(byLocaleThenName)
      .map((voice) => this.voiceMapper.toEngineVoice(voice, inCatalog.has(voice.voiceCode)))
  }

  public async listAll(query: VoiceListQueryType = {}): Promise<VoiceResponseDto[]> {
    const voices = await this.voiceRepository.listAll(VOICE_ADMIN_LIST, query)
    return voices.map((voice) => this.voiceMapper.toResponse(voice))
  }

  public async createNew(data: CreateVoiceBodyType): Promise<VoiceResponseDto> {
    const engineVoice = await this.findOfferedVoice(data.voiceCode)
    if (await this.voiceRepository.findOne({ voiceCode: engineVoice.voiceCode })) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, VOICE_MESSAGES.CODE_TAKEN)
    }

    const name = data.name ?? this.engineName(engineVoice)
    await this.assertNameFree(name)

    const voice = {
      voiceCode: engineVoice.voiceCode,
      name,
      gender: this.voiceMapper.toGender(engineVoice.gender),
      locale: engineVoice.locale,
      speed: data.speed ?? VOICE_DEFAULTS.SPEED,
      pitch: data.pitch ?? VOICE_DEFAULTS.PITCH,
      status: VOICE_STATUS.DRAFT,
      isDefault: false
    }
    await this.ttsService.getOrCreateAudio(toAudioRequest(voice, VOICE_SAMPLE_TEXT))
    const created = await this.voiceRepository.create(voice)
    return this.voiceMapper.toResponse(created)
  }

  public async update(id: string, data: UpdateVoiceBodyType): Promise<VoiceResponseDto> {
    const voice = await this.findExisting(id)
    if (data.name !== undefined) await this.assertNameFree(data.name, voice.id)

    const sound = { voiceCode: voice.voiceCode, speed: data.speed ?? voice.speed, pitch: data.pitch ?? voice.pitch }
    const soundChanged = sound.speed !== voice.speed || sound.pitch !== voice.pitch
    if (soundChanged) await this.ttsService.getOrCreateAudio(toAudioRequest(sound, VOICE_SAMPLE_TEXT))

    const updated = await this.voiceRepository.updateById(id, {
      ...(data.name !== undefined && { name: data.name }),
      speed: sound.speed,
      pitch: sound.pitch
    })
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, VOICE_MESSAGES.NOT_FOUND)
    return this.voiceMapper.toResponse(updated)
  }

  public async setStatus(id: string, status: VoiceStatus): Promise<VoiceResponseDto> {
    const voice = await this.findExisting(id)
    assertCanChangeStatus(voice.status, status)

    if (status === VOICE_STATUS.INACTIVE) {
      if (voice.status === VOICE_STATUS.INACTIVE) return this.voiceMapper.toResponse(voice)
      const updated = await this.voiceRepository.updateOne({ _id: id, isDefault: false }, { status })
      if (!updated) throw new AppError(ERROR_CODES.BAD_REQUEST, VOICE_MESSAGES.DEFAULT_CANNOT_TURN_OFF)
      return this.voiceMapper.toResponse(updated)
    }

    const active = voice.status === VOICE_STATUS.ACTIVE ? voice : await this.voiceRepository.updateById(id, { status })
    if (!active) throw new AppError(ERROR_CODES.NOT_FOUND, VOICE_MESSAGES.NOT_FOUND)
    return this.voiceMapper.toResponse(await this.becomeDefaultIfNone(active))
  }

  public async deleteDraft(id: string): Promise<void> {
    const deleted = await this.voiceRepository.hardDeleteMany({ _id: id, status: VOICE_STATUS.DRAFT })
    if (deleted > 0) return
    await this.findExisting(id)
    throw new AppError(ERROR_CODES.CONFLICT, CONTENT_STATUS_MESSAGES.NOT_DRAFT)
  }

  public async setDefault(id: string): Promise<VoiceResponseDto> {
    const voice = await this.findExisting(id)
    if (voice.isDefault) return this.voiceMapper.toResponse(voice)
    if (voice.status !== VOICE_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, VOICE_MESSAGES.DEFAULT_MUST_BE_ACTIVE)
    }

    const promoted = await this.transactionRunner.run(async () => {
      await this.voiceRepository.updateMany({ isDefault: true, _id: { $ne: id } }, { isDefault: false })
      const updated = await this.voiceRepository.updateOne(
        { _id: id, status: VOICE_STATUS.ACTIVE },
        { isDefault: true }
      )
      if (!updated) throw new AppError(ERROR_CODES.BAD_REQUEST, VOICE_MESSAGES.DEFAULT_MUST_BE_ACTIVE)
      return updated
    })
    return this.voiceMapper.toResponse(promoted)
  }

  public async getList(): Promise<PublicVoiceResponseDto[]> {
    const voices = await this.voiceRepository.listAll(VOICE_LIST, {}, { status: VOICE_STATUS.ACTIVE })
    return voices.map((voice) => this.voiceMapper.toPublicResponse(voice))
  }

  public async getDefault(): Promise<PublicVoiceResponseDto> {
    const voice = await this.voiceRepository.findOne({ isDefault: true, status: VOICE_STATUS.ACTIVE })
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, VOICE_MESSAGES.DEFAULT_NOT_FOUND)
    return this.voiceMapper.toPublicResponse(voice)
  }

  public async getRandomVoice(): Promise<Entity<VoiceType>> {
    const voice = await this.voiceRepository.getRandom()
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, VOICE_MESSAGES.ACTIVE_NOT_FOUND)
    return voice
  }

  public async getSampleAudio(id: string): Promise<{ audioUrl: string }> {
    const voice = await this.findExisting(id)
    const { audioUrl } = await this.ttsService.getOrCreateAudio(toAudioRequest(voice, VOICE_SAMPLE_TEXT))
    return { audioUrl }
  }

  public async resolveVoice(id: string): Promise<Entity<VoiceType>> {
    const { requested, fallback } = await this.voiceRepository.findActiveOrDefault(id)
    const voice = requested ?? fallback
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, VOICE_MESSAGES.DEFAULT_NOT_FOUND)
    return voice
  }

  public async getAudio(voiceId: string, text: string): Promise<TTSAudioResult> {
    const voice = await this.resolveVoice(voiceId)
    return await this.ttsService.getOrCreateAudio(toAudioRequest(voice, text))
  }

  public async getAudios(
    voiceId: string,
    texts: string[],
    options?: TTSAudioOptions
  ): Promise<(TTSAudioResult | null)[]> {
    const voice = await this.resolveVoice(voiceId)
    return await this.ttsService.getOrCreateAudios(
      texts.map((text) => toAudioRequest(voice, text)),
      options
    )
  }

  public async findActiveById(id: string): Promise<Entity<VoiceType>> {
    const voice = await this.voiceRepository.findOne({ _id: id, status: VOICE_STATUS.ACTIVE })
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, VOICE_MESSAGES.ACTIVE_NOT_FOUND)
    return voice
  }

  private async listOfferedVoices(): Promise<ProviderVoice[]> {
    const voices = await this.ttsService.listVoices()
    return voices.filter(isOffered)
  }

  private async findOfferedVoice(voiceCode: string): Promise<ProviderVoice> {
    const wanted = voiceCode.toLowerCase()
    const voice = (await this.listOfferedVoices()).find((item) => item.voiceCode.toLowerCase() === wanted)
    if (!voice) throw new AppError(ERROR_CODES.BAD_REQUEST, VOICE_MESSAGES.NOT_OFFERED)
    return voice
  }

  private engineName(voice: ProviderVoice): string {
    const parsed = voiceNameSchema.safeParse(voice.name)
    if (!parsed.success) throw new AppError(ERROR_CODES.BAD_REQUEST, VOICE_MESSAGES.NAME_REQUIRED)
    return parsed.data
  }

  private async assertNameFree(name: string, ownId?: string): Promise<void> {
    const holder = await this.voiceRepository.findByNameIgnoringCase(name)
    if (holder && holder.id !== ownId) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, VOICE_MESSAGES.NAME_TAKEN)
  }

  private async findExisting(id: string): Promise<Entity<VoiceType>> {
    const voice = await this.voiceRepository.findById(id)
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, VOICE_MESSAGES.NOT_FOUND)
    return voice
  }

  private async becomeDefaultIfNone(voice: Entity<VoiceType>): Promise<Entity<VoiceType>> {
    if (voice.isDefault || (await this.voiceRepository.count({ isDefault: true })) > 0) return voice
    try {
      const promoted = await this.voiceRepository.updateOne(
        { _id: voice.id, status: VOICE_STATUS.ACTIVE },
        { isDefault: true }
      )
      return promoted ?? voice
    } catch (error) {
      if (isDuplicateKeyError(error)) return voice
      throw error
    }
  }
}
