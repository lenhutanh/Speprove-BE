export const GROUP_TOKENS = {
  IGroupRepository: Symbol('IGroupRepository')
} as const

export const GROUP_NAME = {
  ADMIN: 'Admin',
  USER: 'User'
} as const

export const SYSTEM_GROUP_NAMES: readonly string[] = [GROUP_NAME.ADMIN, GROUP_NAME.USER]

export const GROUP_LIMITS = {
  NAME_MIN: 3,
  NAME_MAX: 50,
  DESCRIPTION_MAX: 255
} as const
