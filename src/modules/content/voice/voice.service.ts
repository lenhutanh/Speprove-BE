import { STATUS } from '~/core/persistence/status.constants'
import { CLOUD_FOLDERS } from '~/modules/file/adapters/storage/storage.constants'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IVoiceRepository } from './voice.repository.interface'
import { CreateVoiceBodyType, UpdateVoiceBodyType } from './voice.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { FileService } from '../../file/file.service'
import { VoiceMapper } from './voice.mapper'
import { INSTRUCTION_SCRIPTS } from '../../practice/mock-test/speaking-session.constants'
import { GeneratedAudioService } from '../../tts/generated-audio.service'
import { VOICE_SAMPLE_TEXT } from './voice.constants'
import { VOICE_LIST } from './voice.validation'
import { logger } from '~/core/logging/logger'

@singleton()
export class VoiceService {
  constructor(
    private readonly fileService: FileService,
    @inject(TOKENS.IVoiceRepository) private readonly voiceRepository: IVoiceRepository,
    private readonly voiceMapper: VoiceMapper,
    private readonly generatedAudioService: GeneratedAudioService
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

  public async getList() {
    const voices = await this.voiceRepository.listAll(
      VOICE_LIST,
      { status: STATUS.ACTIVE },
      { path: 'sampleAudioFileId', select: 'url' }
    )
    return this.voiceMapper.toResponseList(voices)
  }

  public async activate(id: string) {
    const voice = await this.voiceRepository.findById(id)

    if (!voice) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice not found')
    }

    if (voice.status !== STATUS.PENDING) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot activate')
    }

    const audioFile = await this.fileService.generateAndSaveAudio({
      text: VOICE_SAMPLE_TEXT,
      voiceCode: voice.voiceCode,
      speed: voice.speed,
      pitch: voice.pitch,
      folder: CLOUD_FOLDERS.VOICE_SAMPLES
    })

    // Pre-warm the cache for instruction audios in the background
    Promise.all(
      Object.values(INSTRUCTION_SCRIPTS).map((text) =>
        this.generatedAudioService.getOrCreate({ text, voiceId: voice.id }).catch((err) => {
          logger.error(`Failed to pre-warm audio for text: "${text}"`, err)
        })
      )
    )

    return this.voiceRepository.updateById(id, {
      sampleAudioFileId: audioFile.id,
      status: STATUS.ACTIVE
    })
  }

  public async getDefault() {
    const voice = await this.voiceRepository.findOne(
      { isDefault: true, status: STATUS.ACTIVE },
      {
        populate: 'sampleAudioFileId'
      }
    )
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, 'Default voice not found')
    return this.voiceMapper.toResponse(voice)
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

  public async getSampleAudio(id: string) {
    const voice = await this.voiceRepository.findById(id)
    if (!voice) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice not found')
    }

    if (voice.status !== STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice is not active')
    }

    if (voice.sampleAudioFileId) {
      const populatedVoice = await this.voiceRepository.findById(id, { populate: 'sampleAudioFileId' })
      const fileNode = populatedVoice?.sampleAudioFileId as any
      if (fileNode?.url) {
        return { audioUrl: fileNode.url }
      }
    }

    const audioFile = await this.fileService.generateAndSaveAudio({
      text: VOICE_SAMPLE_TEXT,
      voiceCode: voice.voiceCode,
      speed: voice.speed,
      pitch: voice.pitch ?? 0,
      folder: CLOUD_FOLDERS.VOICE_SAMPLES
    })

    await this.voiceRepository.updateById(id, {
      sampleAudioFileId: audioFile.id
    })

    return { audioUrl: audioFile.url }
  }

  public async findActiveById(id: string) {
    const voice = await this.voiceRepository.findOne({ _id: id, status: STATUS.ACTIVE })
    if (!voice) throw new AppError(ERROR_CODES.NOT_FOUND, 'Active voice not found')
    return voice
  }
}
