import { EdgeTTS } from 'node-edge-tts'
import { generateSecMsGecToken, SEC_MS_GEC_VERSION, TRUSTED_CLIENT_TOKEN } from 'node-edge-tts/dist/drm'
import { singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { PROVIDER_VOICE_GENDER, TTS_MESSAGES, TTS_RESILIENCE } from '../tts.constants'
import { ITTSProvider, ProviderVoice, ProviderVoiceGender, SynthesizeOptions } from './tts.provider.interface'

const EDGE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3'
const EDGE_VOICE_LIST_URL = 'https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list'

type EdgeVoice = {
  ShortName: string
  Gender: string
  Locale: string
  LocaleName: string
}

const toEdgePercent = (value: number): string => `${value >= 0 ? '+' : ''}${Math.round(value)}%`

const EDGE_GENDERS: Record<string, ProviderVoiceGender> = {
  Female: PROVIDER_VOICE_GENDER.FEMALE,
  Male: PROVIDER_VOICE_GENDER.MALE
}

const toProviderVoice = (voice: EdgeVoice, gender: ProviderVoiceGender): ProviderVoice => ({
  voiceCode: voice.ShortName,
  name: voice.ShortName.replace(`${voice.Locale}-`, '').replace(/Neural$/, ''),
  gender,
  locale: voice.Locale,
  localeName: voice.LocaleName
})

@singleton()
export class EdgeTTSProvider implements ITTSProvider {
  private readonly resilience: ResilienceClient

  constructor(resilienceRegistry: ResilienceRegistry) {
    this.resilience = resilienceRegistry.getOrCreate(TTS_RESILIENCE.SERVICE_NAME, {
      timeoutMs: TTS_RESILIENCE.TIMEOUT_MS,
      bulkhead: { limit: TTS_RESILIENCE.CONCURRENCY, queue: TTS_RESILIENCE.QUEUE }
    })
  }

  public async synthesize(text: string, options: SynthesizeOptions): Promise<Buffer> {
    return await this.execute(async ({ signal }) => {
      signal.throwIfAborted()
      const tts = new EdgeTTS({
        voice: options.voiceCode,
        rate: toEdgePercent((options.rate - 1) * 100),
        pitch: toEdgePercent(options.pitch),
        outputFormat: EDGE_OUTPUT_FORMAT,
        timeout: TTS_RESILIENCE.TIMEOUT_MS
      })

      const chunks: Buffer[] = []
      for await (const chunk of tts.streamAudio(text)) {
        if (Buffer.isBuffer(chunk)) chunks.push(chunk)
      }

      const audio = Buffer.concat(chunks)
      if (audio.length === 0) throw new Error('Edge TTS returned no audio')
      return audio
    })
  }

  public async listVoices(): Promise<ProviderVoice[]> {
    return await this.execute(async ({ signal }) => {
      const url = new URL(EDGE_VOICE_LIST_URL)
      url.searchParams.set('trustedclienttoken', TRUSTED_CLIENT_TOKEN)
      url.searchParams.set('Sec-MS-GEC', generateSecMsGecToken())
      url.searchParams.set('Sec-MS-GEC-Version', SEC_MS_GEC_VERSION)

      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error(`Edge voice list failed with status ${response.status}`)

      const voices = (await response.json()) as EdgeVoice[]
      return voices.flatMap((voice) => {
        const gender = EDGE_GENDERS[voice.Gender]
        return gender ? [toProviderVoice(voice, gender)] : []
      })
    })
  }

  private async execute<T>(operation: (context: { signal: AbortSignal }) => Promise<T>): Promise<T> {
    try {
      return await this.resilience.execute(operation)
    } catch (error) {
      throw new AppError(ERROR_CODES.SERVICE_UNAVAILABLE, TTS_MESSAGES.UNAVAILABLE, { cause: error })
    }
  }
}
