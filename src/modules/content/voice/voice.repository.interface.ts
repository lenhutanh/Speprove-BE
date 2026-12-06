import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { VoiceType } from './voice.model'

export interface IVoiceRepository extends IBaseRepository<VoiceType> {
  getRandom(): Promise<Entity<VoiceType> | null>
}
