import { CONTENT_STATUS, ContentStatus } from '../content-status.constants'

export const PART2_CATEGORY = {
  OBJECT: 'OBJECT',
  PERSON: 'PERSON',
  EVENT: 'EVENT',
  ACTIVITY: 'ACTIVITY',
  PLACE: 'PLACE',
  FAVOURITE: 'FAVOURITE'
} as const

export const PART_KIND = {
  ONE: 1,
  TWO: 2,
  THREE: 3
} as const

export type PartKind = (typeof PART_KIND)[keyof typeof PART_KIND]

export const QUESTION_STATUS = CONTENT_STATUS

export type QuestionStatus = ContentStatus

export const QUESTION_LIMITS = {
  CONTENT_MIN: 1,
  CONTENT_MAX: 1000,
  BULLET_MIN: 1,
  BULLET_MAX: 300,
  BULLETS_MAX: 10,
  IMPORT_MAX: 100
} as const

export const QUESTION_IMPORT_RATE = {
  LIMIT: 10,
  WINDOW_MS: 60_000,
  ACTION: 'question-import'
} as const

export const QUESTION_PERMISSION = {
  LIST: { name: 'Danh sách câu hỏi', code: 'QUESTION:LIST', description: 'List all questions' },
  CREATE: { name: 'Thêm mới câu hỏi', code: 'QUESTION:CREATE', description: 'Create new question' },
  UPDATE: {
    name: 'Cập nhật câu hỏi',
    code: 'QUESTION:UPDATE',
    description: 'Update a question, activate or pause it, delete a draft'
  }
} as const

export const QUESTION_MESSAGES = {
  NOT_FOUND: 'Question not found',
  TAKEN: 'Question already exists',
  TOPIC_MISSING: 'Topic not found',
  CUE_CARD_MISSING: 'Part 2 question not found',
  TOPIC_IS_DRAFT: 'A draft topic cannot have questions, activate the topic first',
  HAS_CHILDREN: 'This cue card still has Part 3 questions, delete them first',
  DRAFT_IN_IMPORT: 'A question of the import is still a draft, activate it first',
  IS_DRAFT: 'A draft question cannot be linked, activate it first',
  PART2_ONLY: 'Only a Part 2 question has a category and bullet points',
  PARENT_NOT_CUE_CARD: 'The parent must be a Part 2 question',
  IMPORT_DUPLICATE: 'The same question appears twice in the list',
  IMPORT_RATE: 'Too many imports, please try again later'
} as const

export const QUESTION_TOKENS = {
  IQuestionRepository: Symbol('IQuestionRepository')
} as const

export type Part2Category = (typeof PART2_CATEGORY)[keyof typeof PART2_CATEGORY]
