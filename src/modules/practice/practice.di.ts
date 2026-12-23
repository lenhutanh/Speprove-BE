import { registerAttemptModule } from './attempt/attempt.di'
import { registerMockTestModule } from './mock-test/mock-test.di'

export const registerPracticeModule = () => {
  registerMockTestModule()
  registerAttemptModule()
}
