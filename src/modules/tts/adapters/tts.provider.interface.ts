export type SynthesizeOptions = {
  voiceCode: string
  rate: number
  pitch: number
}

export type ProviderVoiceGender = 'female' | 'male'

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
