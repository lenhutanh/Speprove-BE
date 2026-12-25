import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { shuffle } from '~/core/utils/random.util'
import { CatalogUnitDto, CONTENT_DIFFICULTY, FORECAST_MESSAGES, PART_KIND, type PartKind } from '../../content/public'
import { LEVEL_TEST_QUESTIONS, MOCK_TEST_QUESTIONS } from './mock-test.constants'

/** The last time the learner spoke each question. */
export type Practiced = ReadonlyMap<string, Date>

const idsOf = (unit: CatalogUnitDto, part: PartKind): string[] =>
  unit.questions.filter((question) => question.part === part).map((question) => question.questionId)

export const notEnough = () => new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.NOT_ENOUGH_CONTENT)

/** New questions first, in a random order, then the ones spoken longest ago. */
const newestLast = (ids: string[], practiced: Practiced): string[] =>
  shuffle(ids).sort((a, b) => (practiced.get(a)?.getTime() ?? 0) - (practiced.get(b)?.getTime() ?? 0))

const inOrderOf = (all: string[], picked: string[]): string[] => all.filter((id) => picked.includes(id))

/** 3 questions of one topic, a cue card and 2 of its Part 3 questions: MEDIUM and new to the learner when possible. */
export const pickPlacement = (units: CatalogUnitDto[], practiced: Practiced): string[] => {
  const pickUnit = (part: PartKind, minQuestions: number): CatalogUnitDto => {
    const usable = shuffle(units.filter((unit) => unit.part === part && unit.questions.length >= minQuestions))
    const fresh = usable.filter((unit) => !unit.questions.some(({ questionId }) => practiced.has(questionId)))
    const isMedium = (unit: CatalogUnitDto) => unit.difficulty === CONTENT_DIFFICULTY.MEDIUM

    const picked = fresh.find(isMedium) ?? fresh[0] ?? usable.find(isMedium) ?? usable[0]
    if (!picked) throw notEnough()
    return picked
  }
  const sample = (ids: string[], size: number) => inOrderOf(ids, shuffle(ids).slice(0, size))

  const { part1, part3 } = LEVEL_TEST_QUESTIONS
  const topic = pickUnit(PART_KIND.ONE, part1)
  const cueCard = pickUnit(PART_KIND.TWO, 1 + part3)
  return [...sample(idsOf(topic, PART_KIND.ONE), part1), cueCard.id, ...sample(idsOf(cueCard, PART_KIND.THREE), part3)]
}

type Choice = { ids: string[]; rank: [practiced: number, order: number] }

/**
 * The size of a full test. New questions of the themes the learner worked on come first, then new ones of other themes,
 * then the ones spoken longest ago (AC26).
 */
export const pickMilestone = (units: CatalogUnitDto[], practiced: Practiced, themeIds: string[]): string[] => {
  const rankOf = (unit: CatalogUnitDto, ids: string[]): Choice['rank'] => {
    const times = ids.flatMap((id) => practiced.get(id)?.getTime() ?? [])
    const isOutside = !unit.themeId || !themeIds.includes(unit.themeId)
    return [times.length, times.length === 0 ? Number(isOutside) : Math.max(...times)]
  }
  const pick = (part: PartKind, count: number, questionsOf: (unit: CatalogUnitDto) => string[] | null): string[] => {
    const choices = shuffle(units).flatMap((unit): Choice[] => {
      const ids = unit.part === part ? questionsOf(unit) : null
      return ids ? [{ ids, rank: rankOf(unit, ids) }] : []
    })
    if (choices.length < count) throw notEnough()
    return choices
      .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1])
      .slice(0, count)
      .flatMap(({ ids }) => ids)
  }
  const best = (unit: CatalogUnitDto, part: PartKind, size: number): string[] | null => {
    const all = idsOf(unit, part)
    return all.length >= size ? inOrderOf(all, newestLast(all, practiced).slice(0, size)) : null
  }

  const { part1Topics, part1PerTopic, part3 } = MOCK_TEST_QUESTIONS
  // Without a cue card that has all the questions, the longest discussion there is
  const discussions = units.filter((unit) => unit.part === PART_KIND.TWO).map((unit) => idsOf(unit, PART_KIND.THREE))
  const discussion = Math.min(part3, Math.max(1, ...discussions.map((ids) => ids.length)))
  return [
    ...pick(PART_KIND.ONE, part1Topics, (unit) => best(unit, PART_KIND.ONE, part1PerTopic)),
    ...pick(PART_KIND.TWO, 1, (unit) => {
      const questions = best(unit, PART_KIND.THREE, discussion)
      return questions && [unit.id, ...questions]
    })
  ]
}
