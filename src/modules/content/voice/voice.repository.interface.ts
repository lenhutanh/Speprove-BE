import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { VoiceType } from './voice.model'

export type ActiveOrDefaultVoice = {
  requested: Entity<VoiceType> | null
  fallback: Entity<VoiceType> | null
}

export interface IVoiceRepository extends IBaseRepository<VoiceType> {
  getRandom(): Promise<Entity<VoiceType> | null>
  findActiveOrDefault(id: string): Promise<ActiveOrDefaultVoice>
  findByNameIgnoringCase(name: string): Promise<Entity<VoiceType> | null>
}
