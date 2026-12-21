export const PRICING_TYPE = {
  PRACTICE: 'PRACTICE',
  MOCK: 'MOCK'
} as const

export type PricingType = (typeof PRICING_TYPE)[keyof typeof PRICING_TYPE]

export const PRICING_LIMITS = {
  PART_MIN: 1,
  PART_MAX: 3,
  POINTS_MIN: 1,
  POINTS_MAX: 1000
} as const

export const PRICING_SEED = [
  { type: PRICING_TYPE.PRACTICE, part: 1, points: 5 },
  { type: PRICING_TYPE.PRACTICE, part: 2, points: 20 },
  { type: PRICING_TYPE.PRACTICE, part: 3, points: 10 },
  { type: PRICING_TYPE.MOCK, part: 1, points: 40 },
  { type: PRICING_TYPE.MOCK, part: 2, points: 20 },
  { type: PRICING_TYPE.MOCK, part: 3, points: 50 },
  { type: PRICING_TYPE.MOCK, part: null, points: 100 }
] as const

export const PRICING_PERMISSION = {
  GROUP: { name: 'Quản lý Bảng giá', description: 'Nhóm quyền cho phép quản lý giá mỗi lượt' },
  UPDATE: { name: 'Cập nhật Bảng giá', code: 'PRICING:UPDATE', description: 'Change the points charged for an action' }
} as const
