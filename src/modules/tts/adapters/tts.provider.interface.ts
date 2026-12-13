import { PROVIDER_VOICE_GENDER } from '../tts.constants'

export type SynthesizeOptions = {
  voiceCode: string
  rate: number
  pitch: number
}

export type ProviderVoiceGender = (typeof PROVIDER_VOICE_GENDER)[keyof typeof PROVIDER_VOICE_GENDER]

export type ProviderVoice = {
  voiceCode: string
  name: string
  gender: ProviderVoiceGender
  locale: string
  localeName: string
}

export interface ITTSProvider {
  synthesize(text: string, options: SynthesizeOptions): Promise<Buffer>
  listVoices(): Promise<ProviderVoice[]>
}
