import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { CONTENT_STATUS, CONTENT_STATUS_MESSAGES, ContentStatus } from './content-status.constants'

const NEXT_STATUS: Record<ContentStatus, readonly ContentStatus[]> = {
  [CONTENT_STATUS.DRAFT]: [CONTENT_STATUS.ACTIVE],
  [CONTENT_STATUS.ACTIVE]: [CONTENT_STATUS.INACTIVE],
  [CONTENT_STATUS.INACTIVE]: [CONTENT_STATUS.ACTIVE]
}

export const canChangeStatus = (from: ContentStatus, to: ContentStatus): boolean => NEXT_STATUS[from].includes(to)

export const assertCanChangeStatus = (from: ContentStatus, to: ContentStatus): void => {
  if (from !== to && !canChangeStatus(from, to)) {
    throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, CONTENT_STATUS_MESSAGES.NOT_ALLOWED)
  }
}
