export const PERMISSION_GROUP_TOKENS = {
  IPermissionGroupRepository: Symbol('IPermissionGroupRepository')
} as const

export const PERMISSION_GROUP_LIMITS = {
  NAME_MIN: 3,
  NAME_MAX: 50
} as const
