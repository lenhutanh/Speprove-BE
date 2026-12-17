import { CONTENT_STATUS, ContentStatus } from '../content-status.constants'

export const TOPIC_STATUS = CONTENT_STATUS

export type TopicStatus = ContentStatus

export const TOPIC_LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 150,
  IMPORT_MAX: 100
} as const

export const TOPIC_IMPORT_RATE = {
  LIMIT: 10,
  WINDOW_MS: 60_000,
  ACTION: 'topic-import'
} as const

export const TOPIC_PERMISSION = {
  LIST: { name: 'Danh sách chủ đề', code: 'TOPIC:LIST', description: 'List all topics' },
  CREATE: { name: 'Thêm mới chủ đề', code: 'TOPIC:CREATE', description: 'Create new topic' },
  UPDATE: {
    name: 'Cập nhật chủ đề',
    code: 'TOPIC:UPDATE',
    description: 'Update a topic, activate or pause it, delete a draft'
  }
} as const

export const TOPIC_MESSAGES = {
  NOT_FOUND: 'Topic not found',
  TAKEN: 'Topic already exists',
  IMPORT_DUPLICATE: 'The same topic appears twice in the list',
  IMPORT_RATE: 'Too many imports, please try again later',
  DRAFT_IN_IMPORT: 'A topic of the import is still a draft, activate it first',
  IS_DRAFT: 'A draft topic cannot be linked, activate it first'
} as const

export const TOPIC_TOKENS = {
  ITopicRepository: Symbol('ITopicRepository')
} as const
