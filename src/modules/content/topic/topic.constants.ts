export const TOPIC_STATUS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE'
} as const

export type TopicStatus = (typeof TOPIC_STATUS)[keyof typeof TOPIC_STATUS]

export const TOPIC_LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 150
} as const

export const TOPIC_PERMISSION = {
  LIST: { name: 'Danh sách chủ đề', code: 'TOPIC:LIST', description: 'List all topics' },
  CREATE: { name: 'Thêm mới chủ đề', code: 'TOPIC:CREATE', description: 'Create new topic' },
  UPDATE: { name: 'Cập nhật chủ đề', code: 'TOPIC:UPDATE', description: 'Update a topic and turn it on or off' }
} as const

export const TOPIC_MESSAGES = {
  NOT_FOUND: 'Topic not found',
  TAKEN: 'Topic already exists'
} as const

export const TOPIC_TOKENS = {
  ITopicRepository: Symbol('ITopicRepository')
} as const
