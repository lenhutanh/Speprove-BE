import { CatalogDto, CatalogUnitDto, PART_KIND, PartKind, ThemeRefDto } from '~/modules/content/public'
import {
  Pace,
  SESSION_KIND,
  SESSION_SIZES,
  SessionKind,
  SessionSize,
  THEMES_PER_STAGE,
  WEEKS_PER_STEP
} from '../learning-path.constants'
import type { PathPrices, Schedule } from '../learning-path.type'
import { isSuitable } from './difficulty.util'
import { isFoundation, splitSessions } from './split.util'

/** What the sessions with new questions of an average week cost. Reviews are free to skip, and the Mini test is free. */
export const creditsPerWeek = ({ studyDays, pace }: Schedule, band: number, prices: PathPrices): number => {
  const { counts } = splitSessions({
    studyDays: studyDays.length,
    pace,
    band,
    scores: null,
    isFirstStage: true
  })
  const { part1, part2, part3 } = sessionSizeOf(pace, band)
  const { practice } = prices
  const stage =
    counts[1] * part1 * practice[1] +
    counts[2] * (practice[2] + part2.part3 * practice[3]) +
    counts[3] * part3 * practice[3]
  return Math.round(stage / WEEKS_PER_STEP)
}

export type StageNeeds = { part1: number; cueCards: number; part3: number }

/** Below band 5.0 an answer takes longer, so a Part 1 session has one question less (AC12). */
export const sessionSizeOf = (pace: Pace, band: number): SessionSize => {
  const size = SESSION_SIZES[pace]
  return isFoundation(band) ? { ...size, part1: size.part1 - 1 } : size
}

/** The new questions a stage asks for. */
export const stageNeeds = (plan: SessionKind[], pace: Pace, band: number): StageNeeds => {
  const size = sessionSizeOf(pace, band)
  const countOf = (kind: SessionKind) => plan.filter((item) => item === kind).length
  const cueCards = countOf(SESSION_KIND.PART_2)
  return {
    part1: countOf(SESSION_KIND.PART_1) * size.part1,
    cueCards,
    part3: cueCards * size.part2.part3 + countOf(SESSION_KIND.PART_3) * size.part3
  }
}

type ThemeInput = {
  catalog: CatalogDto
  practiced: ReadonlyMap<string, Date>
  learnedThemeIds: string[]
  themeRound: number
  needs: StageNeeds
  band: number
}

export type ThemeChoice = { themes: ThemeRefDto[]; learnedThemeIds: string[]; themeRound: number }

/** The next themes in the order of the administrator: one, or up to three when they are small (AC4, AC5). */
export const pickThemes = (input: ThemeInput): ThemeChoice => {
  const { catalog, practiced, needs, band } = input
  const withContent = catalog.themes.filter(({ id }) => catalog.units.some((unit) => unit.themeId === id))
  const notLearned = withContent.filter(({ id }) => !input.learnedThemeIds.includes(id))
  const isNewRound = notLearned.length === 0 && withContent.length > 0
  const candidates = isNewRound ? withContent : notLearned
  const themeRound = input.themeRound + (isNewRound ? 1 : 0)

  const countIn = (themes: ThemeRefDto[], part: PartKind) => {
    const isUsable = (unit: CatalogUnitDto) =>
      themes.some(({ id }) => id === unit.themeId) && isSuitable(band, unit.difficulty)
    return catalog.units
      .filter(isUsable)
      .flatMap((unit) => unit.questions)
      .filter((question) => question.part === part && (themeRound > 1 || !practiced.has(question.questionId))).length
  }
  const isEnough = (themes: ThemeRefDto[]) =>
    countIn(themes, PART_KIND.ONE) >= needs.part1 &&
    countIn(themes, PART_KIND.TWO) >= needs.cueCards &&
    countIn(themes, PART_KIND.THREE) >= needs.part3

  const themes: ThemeRefDto[] = []
  for (const theme of candidates) {
    if (themes.length === THEMES_PER_STAGE || (themes.length > 0 && isEnough(themes))) break
    themes.push({ id: theme.id, name: theme.name })
  }
  return { themes, learnedThemeIds: isNewRound ? [] : input.learnedThemeIds, themeRound }
}
