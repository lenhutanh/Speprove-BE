export const QUEUE_NAME = {
  NOTIFICATION: 'notification-queue',
  SPEAKING: 'speaking-queue',
  BILLING: 'billing-queue',
  FILE: 'file-queue'
} as const

export type QueueName = (typeof QUEUE_NAME)[keyof typeof QUEUE_NAME]

export const JOB_NAME = {
  SPEAKING: {
    TRANSCRIBE: 'speaking:transcribe',
    ASSESS: 'speaking:assess',
    EVALUATE: 'speaking:evaluate',
    SCORE_SESSION: 'speaking:score-session',
    EXTRACT_VOCABULARY: 'speaking:extract-vocabulary'
  },
  BILLING: {
    RECONCILE_PAYMENTS: 'billing:reconcile-payments'
  }
} as const
