import { CREDIT_BASE_RATE } from './credit-package.constants'

export const computePoints = (amount: number, bonusPercent: number): number =>
  Math.floor(((amount / CREDIT_BASE_RATE) * (100 + bonusPercent)) / 100)
