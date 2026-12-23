import { container } from 'tsyringe'
import { VoiceRoomRepository } from './voice-room.repository'
import { VOICE_ROOM_TOKENS } from '~/modules/voice-room/voice-room.constants'

export const registerVoiceRoomModule = () => {
  container.registerSingleton(VOICE_ROOM_TOKENS.IVoiceRoomRepository, VoiceRoomRepository)
}
