import mongoose from 'mongoose'
import { Account } from '~/modules/account/account.model'
import { Group } from '~/modules/account/group/group.model'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { CREDIT_PACKAGE_STATUS } from '~/modules/billing/package/credit-package.constants'
import { CreditPackage } from '~/modules/billing/package/credit-package.model'
import { Payment } from '~/modules/billing/payment/payment.model'

export const USER_ID = '64b000000000000000000001'
export const OTHER_ID = '64b000000000000000000002'

export async function createAccount(balance = 0, id?: string) {
  const group = await Group.create({ name: `user-${Math.random()}` })
  const tag = Math.random().toString(36).slice(2)
  return Account.create({
    ...(id ? { _id: id } : {}),
    fullName: `User ${tag}`,
    email: `${tag}@example.com`,
    groupId: group._id,
    status: ACCOUNT_STATUS.ACTIVE,
    balance
  })
}

export const createPackage = (overrides: Record<string, unknown> = {}) =>
  CreditPackage.create({
    amount: 50000,
    bonusPercent: 0,
    points: 100,
    status: CREDIT_PACKAGE_STATUS.ACTIVE,
    ...overrides
  })

export const paymentDocument = (
  userId: string | mongoose.Types.ObjectId,
  orderCode: number,
  overrides: Record<string, unknown> = {}
) => ({
  userId: new mongoose.Types.ObjectId(userId),
  orderCode,
  externalId: `ext-${orderCode}`,
  packageId: new mongoose.Types.ObjectId(),
  amount: 50000,
  points: 100,
  method: 'bank_transfer',
  expiresAt: new Date(Date.now() + 10 * 60_000),
  qrCode: 'qr',
  accountName: 'name',
  accountNumber: '123',
  bin: '970',
  description: 'desc',
  ...overrides
})

export const createPayment = (
  userId: string | mongoose.Types.ObjectId,
  orderCode: number,
  overrides: Record<string, unknown> = {}
) => Payment.create(paymentDocument(userId, orderCode, overrides))
