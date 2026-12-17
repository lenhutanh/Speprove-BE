import { container } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { MockTestRepository } from './mock-test.repository'

export const registerMockTestModule = () => {
  container.registerSingleton(TOKENS.IMockTestRepository, MockTestRepository)
}
