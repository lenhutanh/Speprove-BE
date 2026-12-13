import { singleton } from 'tsyringe'
import { Entity } from '~/core/persistence/entity.util'
import { PROVIDER_VOICE_GENDER, ProviderVoice, ProviderVoiceGender } from '~/modules/tts/public'
import { VOICE_GENDER, VoiceGender } from './voice.constants'
import { EngineVoiceResponseDto, PublicVoiceResponseDto, VoiceResponseDto } from './voice.dto'
import type { VoiceType } from './voice.model'

const GENDER_FROM_PROVIDER: Record<ProviderVoiceGender, VoiceGender> = {
  [PROVIDER_VOICE_GENDER.FEMALE]: VOICE_GENDER.FEMALE,
  [PROVIDER_VOICE_GENDER.MALE]: VOICE_GENDER.MALE
}

@singleton()
export class VoiceMapper {
  toPublicResponse(entity: Entity<VoiceType>): PublicVoiceResponseDto {
    return {
      id: entity.id,
      name: entity.name,
      voiceCode: entity.voiceCode,
      gender: entity.gender,
      locale: entity.locale,
      isDefault: entity.isDefault
    }
  }

  toResponse(entity: Entity<VoiceType>): VoiceResponseDto {
    return {
      ...this.toPublicResponse(entity),
      status: entity.status,
      speed: entity.speed,
      pitch: entity.pitch,
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString()
    }
  }

  toEngineVoice(voice: ProviderVoice, inCatalog: boolean): EngineVoiceResponseDto {
    return {
      voiceCode: voice.voiceCode,
      name: voice.name,
      gender: this.toGender(voice.gender),
      locale: voice.locale,
      localeName: voice.localeName,
      inCatalog
    }
  }

  toGender(gender: ProviderVoiceGender): VoiceGender {
    return GENDER_FROM_PROVIDER[gender]
  }
}
