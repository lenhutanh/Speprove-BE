import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { logger } from '~/core/logging/logger'
import { FILE_PURPOSE, FileService } from '~/modules/file/public'
import { ITTSProvider } from './adapters/tts.provider.interface'
import { IGeneratedAudioRepository } from './generated-audio.repository.interface'
import { TTS_AUDIO_FORMAT, TTS_TOKENS } from './tts.constants'
import { TTSAudioOptions, TTSAudioRequest, TTSAudioResult } from './tts.type'
import { buildTTSCacheKey, normalizeTTSText } from './tts.util'

type KeyedRequest = TTSAudioRequest & { cacheKey: string }

const toKeyedRequests = (requests: TTSAudioRequest[]): KeyedRequest[] =>
  requests.map((request) => ({ ...request, text: normalizeTTSText(request.text), cacheKey: buildTTSCacheKey(request) }))

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000

@singleton()
export class TTSService {
  private readonly inFlight = new Map<string, Promise<TTSAudioResult>>()

  constructor(
    @inject(TTS_TOKENS.ITTSProvider) private readonly provider: ITTSProvider,
    @inject(TOKENS.IGeneratedAudioRepository) private readonly generatedAudioRepository: IGeneratedAudioRepository,
    private readonly fileService: FileService
  ) {}

  public async getOrCreateAudio(request: TTSAudioRequest): Promise<TTSAudioResult> {
    const [result] = await this.getOrCreateAudios([request])
    return result!
  }

  public async findAudios(requests: TTSAudioRequest[]): Promise<(TTSAudioResult | null)[]> {
    const keyed = toKeyedRequests(requests)
    const { cached } = await this.findCached(keyed)
    return keyed.map((request) => cached.get(request.cacheKey) ?? null)
  }

  public async getOrCreateAudios(
    requests: TTSAudioRequest[],
    options: TTSAudioOptions = {}
  ): Promise<(TTSAudioResult | null)[]> {
    const keyed = toKeyedRequests(requests)
    const { cached, staleFileIds } = await this.findCached(keyed)

    const pending = new Map<string, Promise<TTSAudioResult>>()
    for (const request of keyed) {
      if (pending.has(request.cacheKey)) continue
      const hit = cached.get(request.cacheKey)
      pending.set(
        request.cacheKey,
        hit ? Promise.resolve(hit) : this.createShared(request, staleFileIds.get(request.cacheKey))
      )
    }

    const settled = await Promise.allSettled(keyed.map((request) => pending.get(request.cacheKey)!))
    return settled.map((outcome) => {
      if (outcome.status === 'fulfilled') return outcome.value
      if (!options.partial) throw outcome.reason
      logger.warn({ err: outcome.reason }, 'TTS audio skipped')
      return null
    })
  }

  private async findCached(keyed: KeyedRequest[]) {
    const rows = await this.generatedAudioRepository.findByCacheKeys([
      ...new Set(keyed.map((request) => request.cacheKey))
    ])
    const urls = await this.fileService.getPublicUrls(rows.map((row) => row.fileId))

    const cached = new Map<string, TTSAudioResult>()
    const staleFileIds = new Map<string, string>()
    for (const row of rows) {
      const audioUrl = urls.get(row.fileId)
      if (audioUrl) cached.set(row.cacheKey, { fileId: row.fileId, audioUrl })
      else staleFileIds.set(row.cacheKey, row.fileId)
    }
    return { cached, staleFileIds }
  }

  private createShared(request: KeyedRequest, staleFileId?: string): Promise<TTSAudioResult> {
    const existing = this.inFlight.get(request.cacheKey)
    if (existing) return existing

    const created = this.create(request, staleFileId).finally(() => {
      this.inFlight.delete(request.cacheKey)
    })
    this.inFlight.set(request.cacheKey, created)
    return created
  }

  private async create(request: KeyedRequest, staleFileId?: string): Promise<TTSAudioResult> {
    const audio = await this.provider.synthesize(request.text, {
      voiceCode: request.voiceCode,
      rate: request.speed,
      pitch: request.pitch
    })

    const file = await this.fileService.storeBuffer(audio, {
      purpose: FILE_PURPOSE.TTS_AUDIO,
      originalName: TTS_AUDIO_FORMAT.FILE_NAME,
      mimeType: TTS_AUDIO_FORMAT.MIME_TYPE
    })

    if (staleFileId) {
      const updated = await this.generatedAudioRepository.updateOne(
        { cacheKey: request.cacheKey, fileId: staleFileId },
        { $set: { fileId: file.id } }
      )
      if (updated) return { fileId: file.id, audioUrl: file.url }
      return await this.useAudioStoredFirst(request.cacheKey, file.id, file.url)
    }

    try {
      await this.generatedAudioRepository.create({
        cacheKey: request.cacheKey,
        fileId: file.id,
        text: request.text,
        voiceCode: request.voiceCode
      })
      return { fileId: file.id, audioUrl: file.url }
    } catch (error) {
      if (isDuplicateKey(error)) return await this.useAudioStoredFirst(request.cacheKey, file.id, file.url)
      await this.fileService.markDeleted([file.id])
      throw error
    }
  }

  private async useAudioStoredFirst(cacheKey: string, ownFileId: string, ownUrl: string): Promise<TTSAudioResult> {
    const winner = await this.generatedAudioRepository.findByCacheKey(cacheKey)
    if (!winner || winner.fileId === ownFileId) return { fileId: ownFileId, audioUrl: ownUrl }

    const urls = await this.fileService.getPublicUrls([winner.fileId])
    const audioUrl = urls.get(winner.fileId)
    if (!audioUrl) return { fileId: ownFileId, audioUrl: ownUrl }

    await this.fileService.markDeleted([ownFileId])
    return { fileId: winner.fileId, audioUrl }
  }
}
