import { singleton } from 'tsyringe'
import { PROVIDER_VOICE_GENDER } from '../tts.constants'
import { ITTSProvider, ProviderVoice, SynthesizeOptions } from './tts.provider.interface'

const FAKE_TTS_VOICES: ProviderVoice[] = [
  {
    voiceCode: 'en-US-AriaNeural',
    name: 'Aria',
    gender: PROVIDER_VOICE_GENDER.FEMALE,
    locale: 'en-US',
    localeName: 'English (United States)'
  },
  {
    voiceCode: 'en-US-GuyNeural',
    name: 'Guy',
    gender: PROVIDER_VOICE_GENDER.MALE,
    locale: 'en-US',
    localeName: 'English (United States)'
  },
  {
    voiceCode: 'en-GB-SoniaNeural',
    name: 'Sonia',
    gender: PROVIDER_VOICE_GENDER.FEMALE,
    locale: 'en-GB',
    localeName: 'English (United Kingdom)'
  },
  {
    voiceCode: 'fr-FR-DeniseNeural',
    name: 'Denise',
    gender: PROVIDER_VOICE_GENDER.FEMALE,
    locale: 'fr-FR',
    localeName: 'French (France)'
  }
]

@singleton()
export class FakeTTSProvider implements ITTSProvider {
  public failure: Error | null = null
  public delayMs = 0
  public synthesizeCalls = 0

  public async synthesize(text: string, options: SynthesizeOptions): Promise<Buffer> {
    this.synthesizeCalls += 1
    await this.wait()
    if (this.failure) throw this.failure
    return Buffer.from(`fake-mp3|${options.voiceCode}|${text}`)
  }

  public async listVoices(): Promise<ProviderVoice[]> {
    await this.wait()
    if (this.failure) throw this.failure
    return FAKE_TTS_VOICES
  }

  public reset(): void {
    this.failure = null
    this.delayMs = 0
    this.synthesizeCalls = 0
  }

  private async wait(): Promise<void> {
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs))
  }
}
