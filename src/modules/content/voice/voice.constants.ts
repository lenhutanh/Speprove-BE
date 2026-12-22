import { CONTENT_STATUS, ContentStatus } from '../content-status.constants'

export const VOICE_TOKENS = {
  IVoiceRepository: Symbol('IVoiceRepository')
} as const

export const VOICE_STATUS = CONTENT_STATUS

export type VoiceStatus = ContentStatus

export const VOICE_GENDER = {
  FEMALE: 'FEMALE',
  MALE: 'MALE'
} as const

export type VoiceGender = (typeof VOICE_GENDER)[keyof typeof VOICE_GENDER]

export const VOICE_LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 50,
  VOICE_CODE_MIN: 1,
  VOICE_CODE_MAX: 64,
  LOCALE_MIN: 2,
  LOCALE_MAX: 16,
  SPEED_MIN: 0.5,
  SPEED_MAX: 2,
  SPEED_DECIMALS: 2,
  PITCH_MIN: -20,
  PITCH_MAX: 20
} as const

export const VOICE_DEFAULTS = {
  SPEED: 1,
  PITCH: 0
} as const

export const VOICE_NAME_COLLATION = { locale: 'en', strength: 2 } as const

export const VOICE_ENGINE_LOCALE_PREFIX = 'en-'

export const VOICE_CODE_RULE = /^[a-z]{2,3}(-[a-z0-9]+){1,2}-[a-z0-9]+neural$/i
export const VOICE_CODE_RULE_MESSAGE = 'Voice code must be a Microsoft neural voice name, such as en-US-AriaNeural'

export const VOICE_SAMPLE_TEXT =
  "Hi there! I'm really looking forward to practicing with you. Let's dive into some topics and get you ready for your speaking test."

export const VOICE_PERMISSION = {
  GROUP: { name: 'Quản lý giọng đọc', description: 'Nhóm quyền cho phép quản lý các giọng đọc' },
  LIST: { name: 'Danh sách giọng đọc', code: 'VOICE:LIST', description: 'List every voice and the engine voices' },
  CREATE: { name: 'Thêm mới giọng đọc', code: 'VOICE:CREATE', description: 'Create new voice' },
  UPDATE: {
    name: 'Cập nhật giọng đọc',
    code: 'VOICE:UPDATE',
    description: 'Update a voice, activate or pause it, delete a draft and choose the default voice'
  }
} as const

export const VOICE_MESSAGES = {
  NOT_FOUND: 'Voice not found',
  ACTIVE_NOT_FOUND: 'Active voice not found',
  DEFAULT_NOT_FOUND: 'Default voice not found',
  NOT_OFFERED: 'Voice is not offered by the text-to-speech engine',
  CODE_TAKEN: 'Voice is already in the catalog',
  NAME_TAKEN: 'Voice name is already used, send another name',
  NAME_REQUIRED: 'The engine name of this voice cannot be used, send a name',
  DEFAULT_CANNOT_TURN_OFF: 'Make another voice the default before turning this one off',
  DEFAULT_MUST_BE_ACTIVE: 'Only an active voice can be the default'
} as const
