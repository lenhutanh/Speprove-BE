import { describe, expect, it } from 'vitest'
import type { CatalogUnitDto } from '~/modules/content/public'
import type { LatestAnswerDto } from '~/modules/practice/public'
import { answer, catalogOf, NOW, unit } from '../../../../tests/support/learning-path'
import { pickMiniTest } from './mini-test.util'

const DAY = 86_400_000
const daysLater = (days: number) => new Date(NOW.getTime() + days * DAY)

const spokenOf = (from: CatalogUnitDto, days: number, count = from.questions.length, band = 6): LatestAnswerDto[] =>
  from.questions.slice(0, count).map(({ questionId, part, content }) => ({
    ...answer(part, band, { questionId, submittedAt: daysLater(days) }),
    unitId: from.id,
    content
  }))
const pick = (latest: LatestAnswerDto[], ...units: CatalogUnitDto[]) =>
  pickMiniTest({ latest, stageStartedAt: NOW, catalog: catalogOf(...units), random: Math.random })
const idsOf = (item: CatalogUnitDto) => item.questions.map((question) => question.questionId)

describe('questions of the Mini test [learning-path-v2 AC22]', () => {
  it('has 3 Part 1 questions, a cue card and 2 Part 3 questions, all of this stage', () => {
    const [topic, card, other] = [unit(1, { questions: 5 }), unit(2, { questions: 4 }), unit(1)]
    const old = spokenOf(other, -10)
    const ids = pick([...spokenOf(topic, 1), ...spokenOf(card, 2), ...old], topic, card, other)

    expect(new Set(ids).size).toBe(6)
    expect(ids.slice(0, 3).every((id) => idsOf(topic).includes(id))).toBe(true)
    expect(ids[3]).toBe(card.id)
    expect(ids.slice(4).every((id) => idsOf(card).includes(id))).toBe(true)
  })

  it('takes the ones not spoken for longest, whatever their score, and keeps a topic together', () => {
    const [first, second, late] = [unit(1, { questions: 2 }), unit(1, { questions: 2 }), unit(1)]
    const [oldCard, newCard] = [unit(2), unit(2)]
    const latest = [
      ...spokenOf(late, 8, 3, 3),
      ...spokenOf(second, 2),
      ...spokenOf(first, 1),
      ...spokenOf(newCard, 5),
      ...spokenOf(oldCard, 3)
    ]
    const ids = pick(latest)
    expect(new Set(ids.slice(0, 2))).toEqual(new Set(idsOf(first)))
    expect(idsOf(second)).toContain(ids[2])
    expect(ids[3]).toBe(oldCard.id)
  })

  it('asks a new Part 3 question of the same cue card when the stage has too few', () => {
    const [topic, card, another] = [unit(1), unit(2), unit(2)]
    const old = spokenOf(another, -5)
    const ids = pick([...spokenOf(topic, 1), ...spokenOf(card, 1, 2), ...old], topic, card, another)
    expect(ids[4]).toBe(card.questions[1].questionId)
    expect(idsOf(card).slice(2)).toContain(ids[5])
  })

  it('goes on with older questions, then with new ones', () => {
    const [topic, older, fresh, card] = [unit(1), unit(1), unit(1), unit(2)]
    const ids = pick([...spokenOf(topic, 1, 1), ...spokenOf(older, -5, 1)], topic, older, fresh, card)
    expect(ids).toHaveLength(6)
    expect(ids).toContain(topic.questions[0].questionId)
    expect(ids).toContain(older.questions[0].questionId)
    expect(ids[3]).toBe(card.id)
    expect(pickMiniTest({ latest: [], stageStartedAt: NOW, catalog: null, random: Math.random })).toEqual([])
  })
})
