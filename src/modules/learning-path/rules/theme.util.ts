import { CatalogDto, CatalogUnitDto, PART_KIND, PartKind, ThemeRefDto } from '~/modules/content/public'
import { Pace, SESSION_KIND, SessionKind, THEMES_PER_STAGE } from '../learning-path.constants'
import type { PathPrices, Schedule } from '../learning-path.type'
import { isSuitable } from './difficulty.util'
import { planStage } from './plan.util'
import { sessionSizeOf, splitSessions } from './split.util'

export type StageNeeds = { part1: number; cueCards: number; part3: number }

/** The new questions a stage asks for. */
export const stageNeeds = (plan: SessionKind[], pace: Pace, band: number): StageNeeds => {
  const size = sessionSizeOf(pace, band)
  const countOf = (kind: SessionKind) => plan.filter((item) => item === kind).length
  return {
    part1: countOf(SESSION_KIND.PART_1) * size[1],
    cueCards: countOf(SESSION_KIND.PART_2) * size[2],
    part3: countOf(SESSION_KIND.PART_3) * size[3]
  }
}

/** What the new questions of an average week cost. Reviews are free to skip, and the Mini test is free. */
export const creditsPerWeek = ({ studyDays, pace }: Schedule, band: number, { practice }: PathPrices): number => {
  const plan = planStage(splitSessions({ pace, band, scores: null }).counts)
  const { part1, cueCards, part3 } = stageNeeds(plan, pace, band)
  const stage = part1 * practice[1] + cueCards * practice[2] + part3 * practice[3]
  return Math.round((stage * studyDays.length) / plan.length)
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
