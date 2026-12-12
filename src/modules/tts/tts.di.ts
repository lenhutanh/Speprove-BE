import { container } from 'tsyringe'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
import { EdgeTTSProvider } from './adapters/edge-tts.provider'
import { FakeTTSProvider } from './adapters/fake-tts.provider'
import { GeneratedAudioRepository } from './generated-audio.repository'
import { TTS_TOKENS } from './tts.constants'

export const registerTTSModule = () => {
  container.registerSingleton(TOKENS.IGeneratedAudioRepository, GeneratedAudioRepository)

  if (env.NODE_ENV === 'test') {
    container.registerSingleton(TTS_TOKENS.ITTSProvider, FakeTTSProvider)
  } else {
    container.registerSingleton(TTS_TOKENS.ITTSProvider, EdgeTTSProvider)
  }
}
