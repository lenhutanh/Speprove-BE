import { BaseRepository } from '~/core/persistence/base.repository'
import { Voice, VoiceType } from './voice.model'
import { IVoiceRepository } from './voice.repository.interface'
import { STATUS } from '~/core/persistence/status.constants'
import { Entity, toEntity } from '~/core/persistence/entity.util'

export class VoiceRepository extends BaseRepository<VoiceType> implements IVoiceRepository {
  constructor() {
    super(Voice)
  }

  public async getRandom(): Promise<Entity<VoiceType> | null> {
    const result = await this.aggregate<VoiceType>([{ $match: { status: STATUS.ACTIVE } }, { $sample: { size: 1 } }])
    return result.length > 0 ? toEntity(result[0]) : null
  }
}
