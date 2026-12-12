import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { GeneratedAudioType } from './generated-audio.model'

export interface IGeneratedAudioRepository extends IBaseRepository<GeneratedAudioType> {
  findByCacheKeys(cacheKeys: string[]): Promise<Entity<GeneratedAudioType>[]>
  findByCacheKey(cacheKey: string): Promise<Entity<GeneratedAudioType> | null>
}
