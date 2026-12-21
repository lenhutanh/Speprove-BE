import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { CREDIT_PACKAGE_MESSAGES, CREDIT_PACKAGE_NEXT_STATUS, CreditPackageStatus } from './credit-package.constants'

export const assertCanChangeStatus = (from: CreditPackageStatus, to: CreditPackageStatus): void => {
  if (from !== to && !CREDIT_PACKAGE_NEXT_STATUS[from].includes(to)) {
    throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, CREDIT_PACKAGE_MESSAGES.STATUS_NOT_ALLOWED)
  }
}
