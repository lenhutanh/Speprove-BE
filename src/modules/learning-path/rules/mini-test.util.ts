import { shuffle } from '~/core/utils/random.util'
import { vietnamDate } from '~/core/utils/period.util'
import { CatalogDto, PART_KIND, type PartKind } from '~/modules/content/public'
import type { LatestAnswerDto } from '~/modules/practice/public'
import { MINI_TEST_SIZE } from '../learning-path.constants'

type MiniTestInput = {
  /** One answer for each question that can still be asked */
  latest: LatestAnswerDto[]
  stageStartedAt: Date
  catalog: CatalogDto | null
  random: () => number
}

type Question = { questionId: string; unitId: string | null }

/**
 * Questions of this stage, whatever their score, the ones not spoken for longest first (AC22). A stage that has too few
 * takes older ones, then new ones of the forecast.
 */
export const pickMiniTest = ({ latest, stageStartedAt, catalog, random }: MiniTestInput): string[] => {
  const learned = (part: PartKind, isOfStage: boolean): Question[] =>
    shuffle(latest, random)
      .filter((answer) => answer.part === part && answer.submittedAt >= stageStartedAt === isOfStage)
      .sort((a, b) => vietnamDate(a.submittedAt).localeCompare(vietnamDate(b.submittedAt)))

  const spoken = new Set(latest.map((answer) => answer.questionId))
  const fresh = (part: PartKind, unitId?: string): Question[] =>
    shuffle(catalog?.units ?? [], random).flatMap((unit) =>
      unitId && unit.id !== unitId
        ? []
        : unit.questions
            .filter((question) => question.part === part && !spoken.has(question.questionId))
            .map(({ questionId }) => ({ questionId, unitId: unit.id }))
    )
  const take = (count: number, ...lists: Question[][]) => lists.flat().slice(0, count)

  const { part1, part2, part3 } = MINI_TEST_SIZE
  const ofStage = learned(PART_KIND.THREE, true)
  const topicQuestions = take(part1, learned(PART_KIND.ONE, true), learned(PART_KIND.ONE, false), fresh(PART_KIND.ONE))
  const cards = take(part2, learned(PART_KIND.TWO, true), learned(PART_KIND.TWO, false), fresh(PART_KIND.TWO))
  const cardId = cards[0]?.questionId
  const discussion = take(
    part3,
    ofStage.filter((question) => question.unitId === cardId),
    ofStage.filter((question) => question.unitId !== cardId),
    cardId ? fresh(PART_KIND.THREE, cardId) : [],
    learned(PART_KIND.THREE, false),
    fresh(PART_KIND.THREE).filter((question) => question.unitId !== cardId)
  )

  // The examiner finishes a topic before the next one
  const topics = [...new Set(topicQuestions.map((question) => question.unitId))]
  const byTopic = topics.flatMap((topic) => topicQuestions.filter((question) => question.unitId === topic))
  return [...byTopic, ...cards, ...discussion].map((question) => question.questionId)
}
