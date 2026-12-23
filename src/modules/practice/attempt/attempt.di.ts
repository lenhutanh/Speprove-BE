import { container } from 'tsyringe'
import { AttemptRepository } from './attempt.repository'
import { ATTEMPT_TOKENS } from '~/modules/practice/attempt/attempt.constants'

export const registerAttemptModule = () => {
  container.registerSingleton(ATTEMPT_TOKENS.IAttemptRepository, AttemptRepository)
}
