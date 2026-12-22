import { container } from 'tsyringe'
import { VoiceRepository } from './voice.repository'
import { VOICE_TOKENS } from '~/modules/content/voice/voice.constants'

export const registerVoiceModule = () => {
  container.registerSingleton(VOICE_TOKENS.IVoiceRepository, VoiceRepository)
}
