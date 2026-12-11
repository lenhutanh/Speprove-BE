import { container } from 'tsyringe'
import { WorkerRegistry } from '../core/queue/worker.registry'
import { NotificationConsumer } from '../modules/notification/jobs/notification.consumer'
import { SpeakingConsumer } from '../modules/practice/jobs/speaking.consumer'
import { PaymentReconcileConsumer } from '../modules/billing/jobs/payment-reconcile.consumer'
import { PaymentReconcileProducer } from '../modules/billing/jobs/payment-reconcile.producer'
import { FileCleanupConsumer } from '../modules/file/jobs/file-cleanup.consumer'
import { FileCleanupProducer } from '../modules/file/jobs/file-cleanup.producer'
import { logger } from '~/core/logging/logger'

export async function startWorkers(): Promise<void> {
  logger.info('Starting workers...')

  container.resolve(NotificationConsumer).start()
  container.resolve(SpeakingConsumer).start()
  container.resolve(PaymentReconcileConsumer).start()
  await container.resolve(PaymentReconcileProducer).schedule()
  container.resolve(FileCleanupConsumer).start()
  await container.resolve(FileCleanupProducer).schedule()

  logger.info('Workers ready\n')
}

export async function shutdownWorkers(): Promise<void> {
  const workerRegistry = container.resolve(WorkerRegistry)
  await workerRegistry.shutdown()
}
