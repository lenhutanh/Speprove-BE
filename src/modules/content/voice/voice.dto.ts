import type { VoiceGender, VoiceStatus } from './voice.constants'

export type PublicVoiceResponseDto = {
  id: string
  name: string
  voiceCode: string
  gender: VoiceGender
  locale: string
  isDefault: boolean
}

export type VoiceResponseDto = PublicVoiceResponseDto & {
  status: VoiceStatus
  speed: number
  pitch: number
  createdAt: string
  updatedAt: string
}

export type EngineVoiceResponseDto = {
  voiceCode: string
  name: string
  gender: VoiceGender
  locale: string
  localeName: string
  inCatalog: boolean
}
