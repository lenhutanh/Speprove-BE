export const CREDIT_PACKAGE_STATUS = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE'
} as const

export type CreditPackageStatus = (typeof CREDIT_PACKAGE_STATUS)[keyof typeof CREDIT_PACKAGE_STATUS]

export const CREDIT_PACKAGE_NEXT_STATUS: Record<CreditPackageStatus, readonly CreditPackageStatus[]> = {
  [CREDIT_PACKAGE_STATUS.DRAFT]: [CREDIT_PACKAGE_STATUS.ACTIVE],
  [CREDIT_PACKAGE_STATUS.ACTIVE]: [CREDIT_PACKAGE_STATUS.INACTIVE],
  [CREDIT_PACKAGE_STATUS.INACTIVE]: [CREDIT_PACKAGE_STATUS.ACTIVE]
}

export const CREDIT_PACKAGE_MESSAGES = {
  NOT_FOUND: 'Credit package not found',
  NOT_ACTIVE: 'Credit package is not on sale',
  PRICE_TAKEN: 'A credit package with this price already exists',
  STATUS_NOT_ALLOWED: 'This status change is not allowed',
  NOT_DRAFT: 'Only a draft can be deleted'
} as const

/** VND paid for 1 credit before any bonus. */
export const CREDIT_BASE_RATE = 100

export const CREDIT_PACKAGE_LIMITS = {
  AMOUNT_MIN: 1000,
  AMOUNT_MAX: 10_000_000,
  BONUS_PERCENT_MAX: 100,
  POINTS_MIN: 1,
  POINTS_MAX: 200_000
} as const

export const CREDIT_PACKAGE_PERMISSION = {
  GROUP: { name: 'Quản lý Gói điểm', description: 'Nhóm quyền cho phép quản lý các gói điểm' },
  LIST: { name: 'Xem tất cả Gói điểm', code: 'CREDIT_PACKAGE:LIST', description: 'List every credit package' },
  CREATE: { name: 'Thêm mới Gói điểm', code: 'CREDIT_PACKAGE:CREATE', description: 'Create new credit package' },
  UPDATE: { name: 'Cập nhật Gói điểm', code: 'CREDIT_PACKAGE:UPDATE', description: 'Update a credit package' },
  DELETE: { name: 'Xóa Gói điểm', code: 'CREDIT_PACKAGE:DELETE', description: 'Delete a draft credit package' }
} as const
