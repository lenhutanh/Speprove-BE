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

export const QUESTION_STATUS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE'
} as const

export type QuestionStatus = (typeof QUESTION_STATUS)[keyof typeof QUESTION_STATUS]

export const QUESTION_LIMITS = {
  CONTENT_MIN: 1,
  CONTENT_MAX: 1000,
  BULLET_MIN: 1,
  BULLET_MAX: 300,
  BULLETS_MAX: 10
} as const

export const QUESTION_PERMISSION = {
  LIST: { name: 'Danh sách câu hỏi', code: 'QUESTION:LIST', description: 'List all questions' },
  CREATE: { name: 'Thêm mới câu hỏi', code: 'QUESTION:CREATE', description: 'Create new question' },
  UPDATE: { name: 'Cập nhật câu hỏi', code: 'QUESTION:UPDATE', description: 'Update a question and turn it on or off' }
} as const

export const QUESTION_MESSAGES = {
  NOT_FOUND: 'Question not found',
  TAKEN: 'Question already exists',
  TOPIC_MISSING: 'Topic not found',
  CUE_CARD_MISSING: 'Part 2 question not found',
  PART2_ONLY: 'Only a Part 2 question has a category and bullet points'
} as const

export const QUESTION_TOKENS = {
  IQuestionRepository: Symbol('IQuestionRepository')
} as const

export type Part2Category = (typeof PART2_CATEGORY)[keyof typeof PART2_CATEGORY]
