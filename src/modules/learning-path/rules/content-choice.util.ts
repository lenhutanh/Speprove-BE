import { Random, shuffle } from '~/core/utils/random.util'
import { CatalogDto, CatalogQuestionDto, CatalogUnitDto, PART_KIND, PartKind } from '~/modules/content/public'
import { SESSION_KIND, SessionKind, SessionSize, TASK_TYPE } from '../learning-path.constants'
import type { PlannedTask } from '../learning-path.type'
import { difficultiesFor, difficultyRank, distanceTo } from './difficulty.util'

type ChoiceInput = {
  catalog: CatalogDto
  /** The last time each question was spoken */
  practiced: ReadonlyMap<string, Date>
  /** Questions of the open week. Like the ones spoken in this stage, they come back only when nothing else is left */
  usedQuestionIds: string[]
  themeIds: string[]
  stageStartedAt: Date | null
  level: number | null
  /** In the last month before the exam new content comes before the theme */
  isExamMonth: boolean
  random: Random
}

type UnitQuestion = { unit: CatalogUnitDto; question: CatalogQuestionDto }
type Candidate = UnitQuestion & { tier: number[]; rank: number[] }
type SwappedTask = Pick<PlannedTask, 'part' | 'unitId' | 'questionId'>

const compare = (a: number[], b: number[]): number => {
  const index = a.findIndex((value, position) => value !== b[position])
  return index === -1 ? 0 : a[index] - b[index]
}

/**
 * Hands out questions of the active forecast (AC12 to AC14): of the themes first, then new ones, then the nearest
 * difficulty, then the easier ones, then the ones spoken longest ago.
 */
export class ContentChoice {
  private readonly taken = new Set<string>()
  private readonly units: CatalogUnitDto[]

  constructor(private readonly input: ChoiceInput) {
    this.units = shuffle(input.catalog.units, input.random)
  }

  public session(kind: SessionKind, size: SessionSize): PlannedTask[] {
    switch (kind) {
      case SESSION_KIND.PART_1:
        return this.questions(PART_KIND.ONE, size.part1)
      case SESSION_KIND.PART_2:
        return this.cueCard(size.part2.part3)
      case SESSION_KIND.PART_3:
        return this.questions(PART_KIND.THREE, size.part3)
      default:
        return []
    }
  }

  /** Finishes one topic or cue card before it takes the next one. */
  public questions(part: typeof PART_KIND.ONE | typeof PART_KIND.THREE, count: number, unitId?: string): PlannedTask[] {
    const tasks: PlannedTask[] = []
    while (tasks.length < count) {
      const candidates = this.candidatesFor(part).filter(({ unit }) => !unitId || unit.id === unitId)
      const [best] = candidates
      if (!best) break
      const together = candidates.filter(({ unit, tier }) => unit === best.unit && compare(tier, best.tier) === 0)
      tasks.push(...together.slice(0, count - tasks.length).map((candidate) => this.take(candidate)))
    }
    return tasks
  }

  /** One cue card, and Part 3 questions of the same card. */
  public cueCard(part3Count: number): PlannedTask[] {
    const candidates = this.candidatesFor(PART_KIND.TWO)
    const [best] = candidates
    if (!best) return []
    const alike = candidates.filter(({ tier }) => compare(tier, best.tier) === 0)
    const card = alike.find((candidate) => this.hasPart3(candidate, part3Count)) ?? best
    return [this.take(card), ...this.questions(PART_KIND.THREE, part3Count, card.unit.id)]
  }

  /** A question in place of one that is gone: of the same topic or cue card when it has one left. */
  public another({ part, unitId }: Pick<PlannedTask, 'part' | 'unitId'>): PlannedTask[] {
    if (part === PART_KIND.TWO) return this.cueCard(0)
    const ofUnit = unitId ? this.questions(part, 1, unitId) : []
    return ofUnit.length > 0 ? ofUnit : this.questions(part, 1)
  }

  /**
   * Another question of the same part and theme that is new in this stage (AC48). The questions stand in a fixed round,
   * topic after topic and the suitable difficulty first, and the next one after this question is taken, so pressing
   * again shows all of them. A cue card brings `part3Count` Part 3 questions of its own. Empty when none is left.
   */
  public swap({ part, unitId, questionId }: SwappedTask, part3Count: number): PlannedTask[] {
    const themeId = this.units.find((unit) => unit.id === unitId)?.themeId
    const round = this.roundOf(part, themeId)
    const at = round.findIndex(({ question }) => question.questionId === questionId)
    const next = [...round.slice(at + 1), ...round.slice(0, at + 1)].find(
      (item) => !this.isDoneInStage(item.question) && (part !== PART_KIND.TWO || this.hasPart3(item, part3Count))
    )
    if (!next) return []
    const taken = this.take(next)
    return part === PART_KIND.TWO ? [taken, ...this.questions(PART_KIND.THREE, part3Count, next.unit.id)] : [taken]
  }

  /** Of the theme, or of the whole forecast when the unit is no longer in it. */
  private roundOf(part: PartKind, themeId: string | null | undefined): UnitQuestion[] {
    const wanted = difficultiesFor(this.input.level)
    const distance = ({ difficulty }: CatalogUnitDto) => distanceTo(wanted, difficulty)
    return this.units
      .filter((unit) => themeId === undefined || unit.themeId === themeId)
      .sort((a, b) => distance(a) - distance(b) || a.id.localeCompare(b.id))
      .flatMap((unit) =>
        unit.questions
          .filter((question) => question.part === part)
          .sort((a, b) => a.questionId.localeCompare(b.questionId))
          .map((question) => ({ unit, question }))
      )
  }

  /** One answer per part asked. Parts 2 and 3 share a cue card, as in the real test. */
  public sample(parts: PartKind[]): PlannedTask[] {
    const countOf = (part: PartKind) => parts.filter((item) => item === part).length
    const topicQuestions = this.fromOneUnit(PART_KIND.ONE, countOf(PART_KIND.ONE))
    if (countOf(PART_KIND.TWO) === 0) return [...topicQuestions, ...this.questions(PART_KIND.THREE, countOf(3))]
    return [...topicQuestions, ...this.cueCard(countOf(PART_KIND.THREE))]
  }

  private hasPart3({ unit }: UnitQuestion, count: number): boolean {
    const left = unit.questions.filter((item) => item.part === PART_KIND.THREE && !this.isDoneInStage(item))
    return left.length >= count
  }

  private fromOneUnit(part: typeof PART_KIND.ONE, count: number): PlannedTask[] {
    if (count === 0) return []
    const candidates = this.candidatesFor(part)
    const full = candidates.find(({ unit }) => unit.questions.length >= count) ?? candidates[0]
    return full ? this.questions(part, count, full.unit.id) : []
  }

  private candidatesFor(part: PartKind): Candidate[] {
    return this.units
      .flatMap((unit) =>
        unit.questions
          .filter((question) => question.part === part && !this.taken.has(question.questionId))
          .map((question) => this.toCandidate(unit, question))
      )
      .sort((a, b) => compare(a.rank, b.rank))
  }

  private toCandidate(unit: CatalogUnitDto, question: CatalogQuestionDto): Candidate {
    const { practiced, themeIds, level, isExamMonth } = this.input
    const lastAt = practiced.get(question.questionId)
    const isDone = this.isDoneInStage(question)
    const isOutside = themeIds.length > 0 && !(unit.themeId && themeIds.includes(unit.themeId))
    const themeOrNew = [Number(isOutside), Number(lastAt !== undefined)]
    if (isExamMonth) themeOrNew.reverse()

    const difficulty = [distanceTo(difficultiesFor(level), unit.difficulty), difficultyRank(unit.difficulty)]
    return {
      unit,
      question,
      tier: [Number(isDone), ...themeOrNew],
      rank: [Number(isDone), this.spokenCardRank(unit, question), ...themeOrNew, ...difficulty, lastAt?.getTime() ?? 0]
    }
  }

  /** Part 3 goes on with the cue cards spoken in this stage, the one with most questions left first. */
  private spokenCardRank(unit: CatalogUnitDto, { part }: CatalogQuestionDto): number {
    if (part !== PART_KIND.THREE || !this.isSpokenInStage(unit.id)) return 0
    const isLeft = (item: CatalogQuestionDto) =>
      item.part === PART_KIND.THREE && !this.taken.has(item.questionId) && !this.isDoneInStage(item)
    return -unit.questions.filter(isLeft).length
  }

  private isSpokenInStage(questionId: string): boolean {
    const { practiced, stageStartedAt } = this.input
    const lastAt = practiced.get(questionId)
    return lastAt !== undefined && stageStartedAt !== null && lastAt >= stageStartedAt
  }

  private isDoneInStage({ questionId }: CatalogQuestionDto): boolean {
    return this.input.usedQuestionIds.includes(questionId) || this.isSpokenInStage(questionId)
  }

  private take({ unit, question }: UnitQuestion): PlannedTask {
    this.taken.add(question.questionId)
    return {
      type: TASK_TYPE.ANSWER,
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
}
