import { singleton } from 'tsyringe'
import { CONTENT_DIFFICULTY } from '../content-difficulty.constants'
import { PART_KIND } from '../question/question.constants'
import type { CatalogUnitDto } from '../unit/content-unit.dto'
import { ContentUnitService } from '../unit/content-unit.service'
import { DEFAULT_STAGE_NEEDS } from './theme.constants'
import type { DifficultyCountsDto, ThemeCountsDto, ThemeOverviewDto } from './theme.dto'
import { ThemeService } from './theme.service'

const noCounts = (): DifficultyCountsDto => ({
  [CONTENT_DIFFICULTY.EASY]: 0,
  [CONTENT_DIFFICULTY.MEDIUM]: 0,
  [CONTENT_DIFFICULTY.HARD]: 0
})

const countUnits = (units: CatalogUnitDto[]): ThemeCountsDto => {
  const counts = { part1: noCounts(), cueCards: noCounts(), part3: noCounts() }
  const target = { [PART_KIND.ONE]: counts.part1, [PART_KIND.TWO]: counts.cueCards, [PART_KIND.THREE]: counts.part3 }
  for (const { difficulty, questions } of units) {
    for (const { part } of questions) target[part][difficulty] += 1
  }
  return counts
}

const sum = (counts: DifficultyCountsDto): number => Object.values(counts).reduce((total, count) => total + count, 0)

const fillsStage = (counts: ThemeCountsDto): boolean =>
  sum(counts.part1) >= DEFAULT_STAGE_NEEDS.part1 &&
  sum(counts.cueCards) >= DEFAULT_STAGE_NEEDS.cueCards &&
  sum(counts.part3) >= DEFAULT_STAGE_NEEDS.part3

/** Apart from ThemeService, because the forecasts that the counts read depend on it. */
@singleton()
export class ThemeOverviewService {
  constructor(
    private readonly themeService: ThemeService,
    private readonly contentUnitService: ContentUnitService
  ) {}

  public async getOverview(): Promise<ThemeOverviewDto> {
    const [themes, catalog] = await Promise.all([this.themeService.listAll(), this.contentUnitService.getCatalog()])
    const units = catalog?.units ?? []
    const withoutTheme = units.filter((unit) => unit.themeId === null)

    return {
      forecastId: catalog?.forecastId ?? null,
      themes: themes.map((theme) => {
        const counts = countUnits(units.filter((unit) => unit.themeId === theme.id))
        return { ...theme, counts, isEnough: fillsStage(counts) }
      }),
      withoutTheme: {
        topics: withoutTheme.filter((unit) => unit.part === PART_KIND.ONE).length,
        cueCards: withoutTheme.filter((unit) => unit.part === PART_KIND.TWO).length
      }
    }
  }
}
