import type { CreditPackageStatus } from './credit-package.constants'

export type PublicCreditPackageResponseDto = {
  id: string
  amount: number
  bonusPercent: number
  points: number
}

export type AdminCreditPackageResponseDto = PublicCreditPackageResponseDto & {
  status: CreditPackageStatus
  updatedAt: Date
}
