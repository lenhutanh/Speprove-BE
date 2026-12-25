export const QUEUE_NAME = {
  NOTIFICATION: 'notification-queue',
  SPEAKING: 'speaking-queue',
  PRACTICE: 'practice-queue',
  BILLING: 'billing-queue',
  FILE: 'file-queue',
  STAFF_ALERT: 'staff-alert-queue',
  LEARNING_PATH: 'learning-path-queue'
} as const

export type QueueName = (typeof QUEUE_NAME)[keyof typeof QUEUE_NAME]

export const JOB_NAME = {
  SCORING: {
    ATTEMPT: 'scoring:attempt'
  },
  PRACTICE: {
    AGGREGATE_MOCK_TEST: 'practice:aggregate-mock-test',
    RECONCILE: 'practice:reconcile'
  },
  BILLING: {
    RECONCILE_PAYMENTS: 'billing:reconcile-payments'
  },
  STAFF_ALERT: {
    CHECK: 'staff-alert:check'
  },
  LEARNING_PATH: {
    REMIND: 'learning-path:remind'
  }
} as const
