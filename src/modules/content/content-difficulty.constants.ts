export const CONTENT_DIFFICULTY = {
  EASY: 'EASY',
  MEDIUM: 'MEDIUM',
  HARD: 'HARD'
} as const

export type ContentDifficulty = (typeof CONTENT_DIFFICULTY)[keyof typeof CONTENT_DIFFICULTY]
