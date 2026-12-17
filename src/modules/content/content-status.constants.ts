export const CONTENT_STATUS = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE'
} as const

export type ContentStatus = (typeof CONTENT_STATUS)[keyof typeof CONTENT_STATUS]

export const CONTENT_STATUS_MESSAGES = {
  NOT_ALLOWED: 'This status change is not allowed',
  NOT_DRAFT: 'Only a draft can be deleted'
} as const
