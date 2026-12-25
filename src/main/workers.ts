import { container } from 'tsyringe'
import { WorkerRegistry } from '../core/queue/worker.registry'
import { NotificationConsumer } from '../modules/notification/jobs/notification.consumer'
import { ScoringConsumer } from '../modules/assessment/jobs/scoring.consumer'
import { AssessmentService } from '../modules/assessment/public'
import { PracticeConsumer } from '../modules/practice/jobs/practice.consumer'
import { PracticeProducer } from '../modules/practice/jobs/practice.producer'
import { PracticeListener } from '../modules/practice/practice-listener.service'
import { PaymentReconcileConsumer } from '../modules/billing/jobs/payment-reconcile.consumer'
import { PaymentReconcileProducer } from '../modules/billing/jobs/payment-reconcile.producer'
import { FileCleanupConsumer } from '../modules/file/jobs/file-cleanup.consumer'
import { FileCleanupProducer } from '../modules/file/jobs/file-cleanup.producer'
import { StaffAlertConsumer } from '../modules/staff-alert/jobs/staff-alert.consumer'
import { StaffAlertProducer } from '../modules/staff-alert/jobs/staff-alert.producer'
import { PathReminderConsumer } from '../modules/learning-path/jobs/path-reminder.consumer'
import { PathReminderProducer } from '../modules/learning-path/jobs/path-reminder.producer'
import { logger } from '~/core/logging/logger'

export async function startWorkers(): Promise<void> {
  logger.info('Starting workers...')

  container.resolve(NotificationConsumer).start()
  container.resolve(AssessmentService).setListener(container.resolve(PracticeListener))
  container.resolve(ScoringConsumer).startScoring()
  container.resolve(PracticeConsumer).start()
  await container.resolve(PracticeProducer).scheduleReconcile()
  container.resolve(PaymentReconcileConsumer).start()
  await container.resolve(PaymentReconcileProducer).schedule()
  container.resolve(FileCleanupConsumer).start()
  await container.resolve(FileCleanupProducer).schedule()
  container.resolve(StaffAlertConsumer).start()
  await container.resolve(StaffAlertProducer).schedule()
  container.resolve(PathReminderConsumer).start()
  await container.resolve(PathReminderProducer).schedule()

  logger.info('Workers ready\n')
}

export async function shutdownWorkers(): Promise<void> {
  const workerRegistry = container.resolve(WorkerRegistry)
  await workerRegistry.shutdown()
}
