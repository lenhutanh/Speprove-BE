import { container } from 'tsyringe'
import { SessionRepository } from './session.repository'
import { SESSION_TOKENS } from '~/modules/auth/session/session.constants'

export const registerSessionModule = () => {
  container.registerSingleton(SESSION_TOKENS.ISessionRepository, SessionRepository)
}
