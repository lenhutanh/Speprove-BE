import { container } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AttemptRepository } from './attempt.repository'

export const registerAttemptModule = () => {
  container.registerSingleton(TOKENS.IAttemptRepository, AttemptRepository)
}
