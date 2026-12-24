import { container } from 'tsyringe'
import { CacheService } from '~/core/cache/cache.service'
import { TOKENS } from '~/core/di/di.constants'
import { logger } from '~/core/logging/logger'
import { TransactionRunner } from '~/core/persistence/transaction-runner.service'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { PasswordHasher } from '~/core/security/password-hasher.service'
import { TokenService } from '~/core/security/token.service'
import { registerAccountModule } from '~/modules/account/account.di'
import { registerAssessmentModule } from '~/modules/assessment/assessment.di'
import { registerAuthModule } from '~/modules/auth/auth.di'
import { registerBillingModule } from '~/modules/billing/billing.di'
import { registerContentModule } from '~/modules/content/content.di'
import { registerFileModule } from '~/modules/file/file.di'
import { registerLearningPathModule } from '~/modules/learning-path/learning-path.di'
import { registerNotificationModule } from '~/modules/notification/notification.di'
import { registerPracticeModule } from '~/modules/practice/practice.di'
import { registerTTSModule } from '~/modules/tts/tts.di'
import { registerVoiceRoomModule } from '~/modules/voice-room/voice-room.di'

export function setupContainer(): void {
  logger.info('Setting up DI container...')

  container.registerSingleton(TOKENS.ITokenService, TokenService)
  container.registerSingleton(TOKENS.IPasswordHasher, PasswordHasher)
  container.registerSingleton(TOKENS.ICacheService, CacheService)
  container.registerSingleton(TOKENS.ITransactionRunner, TransactionRunner)
  container.registerSingleton(QueueRegistry, QueueRegistry)
  container.registerSingleton(WorkerRegistry, WorkerRegistry)
  container.registerSingleton(ResilienceRegistry, ResilienceRegistry)

  registerAccountModule()
  registerAuthModule()
  registerAssessmentModule()
  registerBillingModule()
  registerContentModule()
  registerFileModule()
  registerLearningPathModule()
  registerNotificationModule()
  registerPracticeModule()
  registerTTSModule()
  registerVoiceRoomModule()

  logger.info('DI container ready\n')
}
