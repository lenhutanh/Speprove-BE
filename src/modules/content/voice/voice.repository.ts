import { isValidObjectId } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity, toEntity } from '~/core/persistence/entity.util'
import { VOICE_NAME_COLLATION, VOICE_STATUS } from './voice.constants'
import { Voice, VoiceType } from './voice.model'
import { ActiveOrDefaultVoice, IVoiceRepository } from './voice.repository.interface'

export class VoiceRepository extends BaseRepository<VoiceType> implements IVoiceRepository {
  constructor() {
    super(Voice)
  }

  public async getRandom(): Promise<Entity<VoiceType> | null> {
    const result = await this.aggregate<VoiceType>([
      { $match: { status: VOICE_STATUS.ACTIVE } },
      { $sample: { size: 1 } }
    ])
    return result.length > 0 ? toEntity(result[0]) : null
  }

  public async findActiveOrDefault(id: string): Promise<ActiveOrDefaultVoice> {
    const candidates = isValidObjectId(id) ? [{ _id: id }, { isDefault: true }] : [{ isDefault: true }]
    const voices = await this.findMany({ status: VOICE_STATUS.ACTIVE, $or: candidates }, { limit: 2 })
    return {
      requested: voices.find((voice) => voice.id === id) ?? null,
      fallback: voices.find((voice) => voice.isDefault) ?? null
    }
  }

  public async findByNameIgnoringCase(name: string): Promise<Entity<VoiceType> | null> {
    const document = await this.model.findOne({ name }).collation(VOICE_NAME_COLLATION).lean().exec()
    return document ? toEntity(document as VoiceType) : null
  }
}
