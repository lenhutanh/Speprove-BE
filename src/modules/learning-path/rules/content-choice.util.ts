import { Random, shuffle } from '~/core/utils/random.util'
import {
  CatalogDto,
  CatalogQuestionDto,
  CatalogUnitDto,
  CONTENT_DIFFICULTY,
  ContentDifficulty,
  PartKind
} from '~/modules/content/public'
import type { Criterion } from '~/modules/practice/public'
import { TASK_TYPE } from '../learning-path.constants'
import type { PlannedTask } from '../learning-path.type'
import { recipeOf } from './recipe.util'

const { EASY, MEDIUM, HARD } = CONTENT_DIFFICULTY
const SCALE: ContentDifficulty[] = [EASY, MEDIUM, HARD]

export const difficultiesFor = (level: number | null): ContentDifficulty[] => {
  if (level === null) return [MEDIUM]
  if (level < 5) return [EASY]
  return level <= 6 ? [EASY, MEDIUM] : [MEDIUM, HARD]
}

const distanceTo = (wanted: ContentDifficulty[], difficulty: ContentDifficulty): number =>
  Math.min(...wanted.map((item) => Math.abs(SCALE.indexOf(item) - SCALE.indexOf(difficulty))))

type ChoiceInput = {
  catalog: CatalogDto
  practicedUnits: Map<string, Date>
  usedUnitIds: string[]
  /** null in the last month before the exam, when only new content counts */
  difficulties: ContentDifficulty[] | null
  random: Random
}

/** Hands out questions of the active forecast: new ones first, then the nearest difficulty, then the oldest practiced. */
export class ContentChoice {
  private readonly timesUsed = new Map<string, number>()

  constructor(private readonly input: ChoiceInput) {
    input.usedUnitIds.forEach((id) => this.markUsed(id))
  }

  public block(part: PartKind, criterion: Criterion | null): PlannedTask[] {
    const unit = this.takeUnit(part, 1)
    if (!unit) return []

    const [first, second] = this.questionsOf(unit, part)
    return recipeOf(part, criterion).flatMap(({ type, other }) => {
      if (type === TASK_TYPE.VOCAB && first.wordCount === 0) return []
      if (other && !second) return [this.toTask(TASK_TYPE.REDO, unit, first)]
      return [this.toTask(type, unit, other ? second : first)]
    })
  }

  /** One answer per part asked. Parts 2 and 3 share a cue card, as in the real test. */
  public answers(parts: PartKind[]): PlannedTask[] {
    const countOf = (part: PartKind) => parts.filter((item) => item === part).length
    const cueCardPart = countOf(3) > 0 ? 3 : 2
    const topic = countOf(1) > 0 ? this.takeUnit(1, countOf(1)) : null
    const cueCard = parts.some((part) => part !== 1) ? this.takeUnit(cueCardPart, 1) : null

    return ([1, 2, 3] as const).flatMap((part) => {
      const unit = part === 1 ? topic : cueCard
      const questions = unit ? this.questionsOf(unit, part).slice(0, countOf(part)) : []
      return questions.map((question) => this.toTask(TASK_TYPE.ANSWER, unit!, question))
    })
  }

  private takeUnit(part: PartKind, questions: number): CatalogUnitDto | null {
    const countIn = (unit: CatalogUnitDto) => unit.questions.filter((question) => question.part === part).length
    const candidates = shuffle(
      this.input.catalog.units.filter((unit) => countIn(unit) > 0),
      this.input.random
    )
    const ranked = candidates
      .map((unit) => ({ unit, rank: [countIn(unit) >= questions ? 0 : 1, ...this.rankOf(unit)] }))
      .sort((a, b) => compareRanks(a.rank, b.rank))
    const unit = ranked[0]?.unit ?? null
    if (unit) this.markUsed(unit.id)
    return unit
  }

  private rankOf(unit: CatalogUnitDto): number[] {
    const { practicedUnits, difficulties } = this.input
    const lastAt = practicedUnits.get(unit.id)?.getTime()
    const distance = difficulties ? distanceTo(difficulties, unit.difficulty) : 0
    return [this.timesUsed.get(unit.id) ?? 0, lastAt === undefined ? 0 : 1, lastAt ?? distance]
  }

  private questionsOf(unit: CatalogUnitDto, part: PartKind): CatalogQuestionDto[] {
    const questions = shuffle(
      unit.questions.filter((question) => question.part === part),
      this.input.random
    )
    return questions.sort((a, b) => Number(b.wordCount > 0) - Number(a.wordCount > 0))
  }

  private toTask(type: PlannedTask['type'], unit: CatalogUnitDto, question: CatalogQuestionDto): PlannedTask {
    return {
      type,
      part: question.part,
      unitId: unit.id,
      questionId: question.questionId,
      forecastQuestionId: question.linkId,
      forecastSlug: this.input.catalog.forecastSlug,
      content: question.content,
      wordCount: question.wordCount,
      mockType: null
    }
  }

  private markUsed(unitId: string): void {
    this.timesUsed.set(unitId, (this.timesUsed.get(unitId) ?? 0) + 1)
  }
}

const compareRanks = (a: number[], b: number[]): number => {
  const index = a.findIndex((value, position) => value !== b[position])
  return index === -1 ? 0 : a[index] - b[index]
}
