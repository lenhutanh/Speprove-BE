import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import type { VoiceType } from './voice.model'
import { VoiceResponseDto } from './voice.dto'
import { singleton } from 'tsyringe'

@singleton()
export class VoiceMapper extends BaseMapper<Entity<VoiceType>, VoiceResponseDto> {
  toResponse(entity: Entity<VoiceType>): VoiceResponseDto {
    const file = asPopulated<{ url: string }>(entity.sampleAudioFileId)

    return {
      id: entity.id,
      name: entity.name,
      voiceCode: entity.voiceCode,
      gender: entity.gender,
      locale: entity.locale,
      sampleAudioUrl: file?.url ?? '',
      isDefault: entity.isDefault
    }
  }
}
