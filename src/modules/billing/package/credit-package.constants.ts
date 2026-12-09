export const CREDIT_PACKAGE_LIMITS = {
  AMOUNT_MIN: 1000,
  AMOUNT_MAX: 10_000_000,
  POINTS_MIN: 1,
  POINTS_MAX: 10_000
} as const

export const CREDIT_PACKAGE_PERMISSION = {
  GROUP: { name: 'Quản lý Gói điểm', description: 'Nhóm quyền cho phép quản lý các gói điểm' },
  CREATE: { name: 'Thêm mới Gói điểm', pCode: 'CREDIT_PACKAGE:CREATE', description: 'Create new credit package' }
} as const
