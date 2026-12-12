import { singleton } from 'tsyringe'
import { Entity } from '~/core/persistence/entity.util'
import { VoiceResponseDto } from './voice.dto'
import type { VoiceType } from './voice.model'

@singleton()
export class VoiceMapper {
  toResponse(entity: Entity<VoiceType>, sampleAudioUrl = ''): VoiceResponseDto {
    return {
      id: entity.id,
      name: entity.name,
      voiceCode: entity.voiceCode,
      gender: entity.gender,
      locale: entity.locale,
      sampleAudioUrl,
      isDefault: entity.isDefault
    }
  }
}
