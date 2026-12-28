import { CONTENT_DIFFICULTY, ContentDifficulty } from '~/modules/content/public'
import { BAND_RANGES } from '../learning-path.constants'

const { EASY, MEDIUM, HARD } = CONTENT_DIFFICULTY
const SCALE: ContentDifficulty[] = [EASY, MEDIUM, HARD]

export const rangeOfBand = (band: number) => BAND_RANGES.find(({ below }) => band < below)!

export const difficultiesFor = (level: number | null): ContentDifficulty[] =>
  level === null ? [MEDIUM] : rangeOfBand(level).difficulties

export const difficultyRank = (difficulty: ContentDifficulty): number => SCALE.indexOf(difficulty)

export const distanceTo = (wanted: ContentDifficulty[], difficulty: ContentDifficulty): number =>
  Math.min(...wanted.map((item) => Math.abs(difficultyRank(item) - difficultyRank(difficulty))))

/** One level away still suits the learner: only HARD content below band 5.0 is left out. */
export const isSuitable = (level: number | null, difficulty: ContentDifficulty): boolean =>
  distanceTo(difficultiesFor(level), difficulty) <= 1
