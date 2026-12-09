import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { VoiceRoomType } from './voice-room.model'

export type IVoiceRoomRepository = IBaseRepository<VoiceRoomType>
