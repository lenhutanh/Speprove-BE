import { container } from 'tsyringe'
import { MockTestRepository } from './mock-test.repository'
import { MOCK_TEST_TOKENS } from '~/modules/practice/mock-test/mock-test.constants'

export const registerMockTestModule = () => {
  container.registerSingleton(MOCK_TEST_TOKENS.IMockTestRepository, MockTestRepository)
}
