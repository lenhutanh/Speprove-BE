import { CONTENT_DIFFICULTY, ContentDifficulty } from './content-difficulty.constants'

// Content stored before the field existed has no difficulty and counts as MEDIUM
export const readDifficulty = (difficulty?: ContentDifficulty | null): ContentDifficulty =>
  difficulty ?? CONTENT_DIFFICULTY.MEDIUM

export const difficultyFilter = (difficulty: ContentDifficulty) =>
  difficulty === CONTENT_DIFFICULTY.MEDIUM ? { $in: [difficulty, null] } : difficulty
