import { describe, expect, it } from 'vitest'
import { PROVIDER_VOICE_GENDER } from '~/modules/tts/public'
import { VOICE_GENDER } from './voice.constants'
import { VoiceMapper } from './voice.mapper'

describe('VoiceMapper', () => {
  const mapper = new VoiceMapper()

  it('[AC14b] maps every provider gender to a voice gender', () => {
    expect(mapper.toGender(PROVIDER_VOICE_GENDER.FEMALE)).toBe(VOICE_GENDER.FEMALE)
    expect(mapper.toGender(PROVIDER_VOICE_GENDER.MALE)).toBe(VOICE_GENDER.MALE)
  })

  it('[AC1] maps an engine voice with its catalog flag', () => {
    const voice = {
      voiceCode: 'en-GB-SoniaNeural',
      name: 'Sonia',
      gender: PROVIDER_VOICE_GENDER.FEMALE,
      locale: 'en-GB',
      localeName: 'English (United Kingdom)'
    }

    expect(mapper.toEngineVoice(voice, true)).toEqual({ ...voice, gender: VOICE_GENDER.FEMALE, inCatalog: true })
  })
})
