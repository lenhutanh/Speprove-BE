export const PERMISSION_TOKENS = {
  IPermissionRepository: Symbol('IPermissionRepository')
} as const

export const PERMISSION_LIMITS = {
  NAME_MIN: 3,
  NAME_MAX: 50,
  CODE_MIN: 2,
  CODE_MAX: 50,
  DESCRIPTION_MAX: 255
} as const
