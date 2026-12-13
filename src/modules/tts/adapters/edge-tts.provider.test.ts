import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { PROVIDER_VOICE_GENDER } from '../tts.constants'
import { EdgeTTSProvider } from './edge-tts.provider'

const { edgeOptions, streamChunks } = vi.hoisted(() => ({
  edgeOptions: [] as Record<string, unknown>[],
  streamChunks: { value: [] as unknown[] }
}))

vi.mock('node-edge-tts', () => ({
  EdgeTTS: class {
    constructor(options: Record<string, unknown>) {
      edgeOptions.push(options)
    }

    async *streamAudio() {
      for (const chunk of streamChunks.value) yield chunk
    }
  }
}))

const ARIA = { voiceCode: 'en-US-AriaNeural', rate: 1, pitch: 0 }

describe('EdgeTTSProvider', () => {
  let provider: EdgeTTSProvider

  beforeEach(() => {
    provider = new EdgeTTSProvider(new ResilienceRegistry())
  })

  afterEach(() => {
    edgeOptions.length = 0
    vi.restoreAllMocks()
  })

  describe('synthesize', () => {
    it('collects the audio chunks in memory and ignores word boundaries', async () => {
      streamChunks.value = [Buffer.from('ab'), { part: 'hi', start: 0, end: 1 }, Buffer.from('cd')]

      const audio = await provider.synthesize('Hi', { ...ARIA, rate: 1.2, pitch: -5 })

      expect(audio.toString()).toBe('abcd')
      expect(edgeOptions[0]).toMatchObject({
        voice: 'en-US-AriaNeural',
        rate: '+20%',
        pitch: '-5%',
        outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
      })
    })

    it('[AC8] answers SYS_004 when the engine returns no audio', async () => {
      streamChunks.value = []

      await expect(provider.synthesize('Hi', ARIA)).rejects.toMatchObject({
        code: ERROR_CODES.SERVICE_UNAVAILABLE.code,
        cause: expect.objectContaining({ message: 'Edge TTS returned no audio' })
      })
    })

    it('[AC5] stops calling Edge once the circuit opens', async () => {
      streamChunks.value = []
      for (let i = 0; i < 5; i++) await expect(provider.synthesize('Hi', ARIA)).rejects.toThrow()
      const callsBeforeOpen = edgeOptions.length

      await expect(provider.synthesize('Hi', ARIA)).rejects.toMatchObject({
        code: ERROR_CODES.SERVICE_UNAVAILABLE.code
      })
      expect(edgeOptions).toHaveLength(callsBeforeOpen)
    })
  })

  describe('listVoices', () => {
    it('maps the Edge voice list to provider voices and leaves out genders a voice cannot store', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify([
            {
              ShortName: 'en-GB-SoniaNeural',
              Gender: 'Female',
              Locale: 'en-GB',
              LocaleName: 'English (United Kingdom)'
            },
            {
              ShortName: 'en-US-AndrewMultilingualNeural',
              Gender: 'Male',
              Locale: 'en-US',
              LocaleName: 'English (United States)'
            },
            { ShortName: 'xx-XX-OtherNeural', Gender: 'Neutral', Locale: 'xx-XX', LocaleName: 'Other' }
          ])
        )
      )

      await expect(provider.listVoices()).resolves.toEqual([
        {
          voiceCode: 'en-GB-SoniaNeural',
          name: 'Sonia',
          gender: PROVIDER_VOICE_GENDER.FEMALE,
          locale: 'en-GB',
          localeName: 'English (United Kingdom)'
        },
        {
          voiceCode: 'en-US-AndrewMultilingualNeural',
          name: 'AndrewMultilingual',
          gender: PROVIDER_VOICE_GENDER.MALE,
          locale: 'en-US',
          localeName: 'English (United States)'
        }
      ])
    })

    it('answers SYS_004 when Edge refuses the request', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('denied', { status: 403 }))

      await expect(provider.listVoices()).rejects.toMatchObject({ code: ERROR_CODES.SERVICE_UNAVAILABLE.code })
    })
  })
})
