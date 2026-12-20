export const VOCABULARY_STATUS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE'
} as const

export type VocabularyStatus = (typeof VOCABULARY_STATUS)[keyof typeof VOCABULARY_STATUS]

export const VOCABULARY_TYPE = {
  NOUN: 'NOUN',
  VERB: 'VERB',
  ADJECTIVE: 'ADJECTIVE',
  ADVERB: 'ADVERB',
  PREPOSITION: 'PREPOSITION',
  CONJUNCTION: 'CONJUNCTION',
  PHRASAL_VERB: 'PHRASAL_VERB',
  PHRASE: 'PHRASE',
  IDIOM: 'IDIOM'
} as const

export type VocabularyType = (typeof VOCABULARY_TYPE)[keyof typeof VOCABULARY_TYPE]

export const VOCABULARY_LEVEL = {
  BASIC: 'BASIC',
  INTERMEDIATE: 'INTERMEDIATE',
  ADVANCED: 'ADVANCED'
} as const

export type VocabularyLevel = (typeof VOCABULARY_LEVEL)[keyof typeof VOCABULARY_LEVEL]

export const VOCABULARY_CEFR = {
  A1: 'A1',
  A2: 'A2',
  B1: 'B1',
  B2: 'B2',
  C1: 'C1',
  C2: 'C2'
} as const

export type VocabularyCefr = (typeof VOCABULARY_CEFR)[keyof typeof VOCABULARY_CEFR]

export const VOCABULARY_LEVEL_BY_CEFR: Record<VocabularyCefr, VocabularyLevel> = {
  A1: VOCABULARY_LEVEL.BASIC,
  A2: VOCABULARY_LEVEL.BASIC,
  B1: VOCABULARY_LEVEL.INTERMEDIATE,
  B2: VOCABULARY_LEVEL.INTERMEDIATE,
  C1: VOCABULARY_LEVEL.ADVANCED,
  C2: VOCABULARY_LEVEL.ADVANCED
}

export const VOCABULARY_IMPORT_RATE = {
  LIMIT: 10,
  WINDOW_MS: 60_000,
  ACTION: 'vocabulary-import'
} as const

export const VOCABULARY_LIMITS = {
  TEXT_MIN: 1,
  TEXT_MAX: 255,
  MEANING_MIN: 1,
  MEANING_MAX: 500,
  EXAMPLE_MIN: 1,
  EXAMPLE_MAX: 500,
  IPA_MIN: 1,
  IPA_MAX: 100,
  QUESTIONS_MAX: 200,
  IMPORT_MAX: 100,
  LINKS_MAX: 100,
  COUNTS_MAX: 100
} as const

export const VOCABULARY_PERMISSION = {
  GROUP: { name: 'Quản lý từ vựng', description: 'Nhóm quyền cho phép quản lý kho từ vựng' },
  LIST: { name: 'Danh sách từ vựng', code: 'VOCABULARY:LIST', description: 'List every word' },
  CREATE: { name: 'Thêm mới từ vựng', code: 'VOCABULARY:CREATE', description: 'Create new word' },
  UPDATE: { name: 'Cập nhật từ vựng', code: 'VOCABULARY:UPDATE', description: 'Update a word and turn it on or off' },
  DELETE: { name: 'Xóa từ vựng', code: 'VOCABULARY:DELETE', description: 'Delete a word and its question links' }
} as const

export const VOCABULARY_MESSAGES = {
  NOT_FOUND: 'Vocabulary not found',
  TAKEN: 'This word already exists with this type',
  QUESTION_MISSING: 'Question not found',
  LINK_MISSING: 'This word is not linked to the question',
  TOO_MANY_QUESTIONS: 'A word can be linked to at most 200 questions',
  LINK_SHAPE: 'Link several words to one question, or one word to several questions',
  IMPORT_DUPLICATE: 'This word is repeated in the list',
  IMPORT_RATE: 'Too many imports, please try again later'
} as const

export const VOCABULARY_TOKENS = {
  IVocabularyRepository: Symbol('IVocabularyRepository'),
  IQuestionVocabularyRepository: Symbol('IQuestionVocabularyRepository')
} as const
