import { CONTENT_DIFFICULTY, ContentDifficulty } from '~/modules/content/public'

const { EASY, MEDIUM, HARD } = CONTENT_DIFFICULTY
const SCALE: ContentDifficulty[] = [EASY, MEDIUM, HARD]

export const difficultiesFor = (level: number | null): ContentDifficulty[] => {
  if (level === null) return [MEDIUM]
  if (level < 5) return [EASY]
  return level <= 6 ? [EASY, MEDIUM] : [MEDIUM, HARD]
}

export const difficultyRank = (difficulty: ContentDifficulty): number => SCALE.indexOf(difficulty)

export const distanceTo = (wanted: ContentDifficulty[], difficulty: ContentDifficulty): number =>
  Math.min(...wanted.map((item) => Math.abs(difficultyRank(item) - difficultyRank(difficulty))))

/** One level away still suits the learner: only HARD content below band 5.0 is left out. */
export const isSuitable = (level: number | null, difficulty: ContentDifficulty): boolean =>
  distanceTo(difficultiesFor(level), difficulty) <= 1
