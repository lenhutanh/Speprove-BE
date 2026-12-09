import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { SpeakingSessionType } from './speaking-session.model'

export type ISpeakingSessionRepository = IBaseRepository<SpeakingSessionType>
