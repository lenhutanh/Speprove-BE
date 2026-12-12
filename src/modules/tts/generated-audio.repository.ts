import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { GeneratedAudio, GeneratedAudioType } from './generated-audio.model'
import { IGeneratedAudioRepository } from './generated-audio.repository.interface'

export class GeneratedAudioRepository extends BaseRepository<GeneratedAudioType> implements IGeneratedAudioRepository {
  constructor() {
    super(GeneratedAudio)
  }

  public async findByCacheKeys(cacheKeys: string[]): Promise<Entity<GeneratedAudioType>[]> {
    if (cacheKeys.length === 0) return []
    return await this.findMany({ cacheKey: { $in: cacheKeys } }, { limit: cacheKeys.length })
  }

  public async findByCacheKey(cacheKey: string): Promise<Entity<GeneratedAudioType> | null> {
    return await this.findOne({ cacheKey })
  }
}
