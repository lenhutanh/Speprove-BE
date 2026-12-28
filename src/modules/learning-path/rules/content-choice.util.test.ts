import { describe, expect, it } from 'vitest'
import { catalogOf, choiceOf, NOW, unit } from '../../../../tests/support/learning-path'
import type { PlannedTask } from '../learning-path.type'
import { QUESTIONS_PER_SESSION } from '../learning-path.constants'
import { addDays, startOfDay } from './day.util'

const { NORMAL: SIZE, FAST } = QUESTIONS_PER_SESSION
const minutesAgo = (count: number) => new Date(NOW.getTime() + 3_600_000 - count * 60_000)
const idsOf = (item: ReturnType<typeof unit>, part: number) => asked(item, part).map(({ questionId }) => questionId)
const unitsOf = (tasks: PlannedTask[]) => [...new Set(tasks.map((task) => task.unitId))]
const daysAgo = (count: number) => startOfDay(addDays('2026-12-21', -count))
const asked = (item: ReturnType<typeof unit>, part: number) =>
  item.questions.filter((question) => question.part === part)

describe('questions of a session', () => {
  it('[AC12, AC13] Part 1 finishes one topic before it takes the next', () => {
    const [first, second] = [unit(1, { questions: 3, difficulty: 'EASY' }), unit(1, { questions: 5 })]
    const tasks = choiceOf(catalogOf(second, first)).session('PART_1', SIZE)
    expect(tasks.map((task) => task.unitId)).toEqual([first.id, first.id, first.id, second.id])
    expect(tasks.every((task) => task.type === 'ANSWER' && task.part === 1)).toBe(true)
  })

  it('[AC13] Part 1 goes on with the topic that was begun, then takes another one of the theme', () => {
    const [begun, easier, outside] = [
      unit(1, { questions: 6, themeId: 'a' }),
      unit(1, { questions: 6, themeId: 'a', difficulty: 'EASY' }),
      unit(1, { questions: 6, themeId: 'b' })
    ]
    const at = (item: ReturnType<typeof unit>, count: number, ago: number) =>
      idsOf(item, 1)
        .slice(0, count)
        .map((questionId) => [questionId, minutesAgo(ago)] as const)
    const next = (practiced: Map<string, Date>) =>
      choiceOf(catalogOf(easier, outside, begun), { practiced, themeIds: ['a'] })
        .session('PART_1', SIZE)
        .map((task) => task.unitId)

    expect(next(new Map(at(begun, 4, 5)))).toEqual([begun.id, begun.id, easier.id, easier.id])
    // Of two open topics the one spoken last, and one of another theme does not count
    expect(next(new Map([...at(easier, 4, 30), ...at(begun, 5, 20)]))).toEqual([
      begun.id,
      easier.id,
      easier.id,
      outside.id
    ])
    expect(next(new Map(at(outside, 4, 5)))).toEqual([easier.id, easier.id, easier.id, easier.id])
  })

  it('[AC13] Part 1 finishes its topic also in a later round, when every question was practiced', () => {
    const [begun, other] = [unit(1, { questions: 5 }), unit(1, { questions: 5, difficulty: 'EASY' })]
    const old = [...idsOf(begun, 1), ...idsOf(other, 1)].map((questionId) => [questionId, daysAgo(200)] as const)
    const now = idsOf(begun, 1).slice(0, 4)
    const practiced = new Map([...old, ...now.map((questionId) => [questionId, minutesAgo(5)] as const)])
    const tasks = choiceOf(catalogOf(other, begun), { practiced }).session('PART_1', SIZE)
    expect(tasks.map((task) => task.unitId)).toEqual([begun.id, other.id, other.id, other.id])
  })

  it('[AC12, AC13] Part 2 is one new cue card alone, at every pace', () => {
    const [spoken, card] = [unit(2), unit(2)]
    const practiced = new Map([[spoken.id, minutesAgo(5)]])
    for (const size of Object.values(QUESTIONS_PER_SESSION)) {
      const tasks = choiceOf(catalogOf(spoken, card), { practiced }).session('PART_2', size)
      expect(tasks.map((task) => [task.part, task.questionId])).toEqual([[2, card.id]])
    }
  })

  describe('Part 3 goes on with the cue cards of the stage', () => {
    const cards = (...questions: number[]) => questions.map((count) => unit(2, { questions: count, themeId: 'a' }))
    const partThree = (units: ReturnType<typeof unit>[], practiced: [string, Date][], size = SIZE) =>
      choiceOf(catalogOf(...units), { practiced: new Map(practiced), themeIds: ['a'] })
        .session('PART_3', size)
        .map((task) => task.unitId)

    it('[AC13] takes the newest card, not the one with most questions', () => {
      const [older, newest, fresh] = cards(6, 3, 6)
      const spoken: [string, Date][] = [
        [older.id, minutesAgo(30)],
        [newest.id, minutesAgo(10)]
      ]
      expect(partThree([fresh, older, newest], spoken)).toEqual([newest.id, newest.id, newest.id])
    })

    it('[AC13] prefers a card without a Part 3 answer to a newer one that was continued', () => {
      const [open, continued] = cards(3, 6)
      const spoken: [string, Date][] = [
        [open.id, minutesAgo(60)],
        [continued.id, minutesAgo(30)],
        [idsOf(continued, 3)[0], minutesAgo(20)]
      ]
      expect(partThree([continued, open], spoken)).toEqual([open.id, open.id, open.id])
      expect(partThree([continued, open], spoken, FAST)).toEqual([open.id, open.id, open.id, continued.id])
    })

    it('[AC13] fills up from the other spoken cards, then from a new card of the theme', () => {
      const [one, two, fresh] = cards(1, 1, 5)
      const outside = unit(2, { questions: 5, themeId: 'b', difficulty: 'EASY' })
      const spoken: [string, Date][] = [
        [one.id, minutesAgo(10)],
        [two.id, minutesAgo(30)]
      ]
      expect(partThree([outside, fresh, two, one], spoken, FAST)).toEqual([one.id, two.id, fresh.id, fresh.id])
    })

    it('[AC13] takes what is left of a continued card before a new one', () => {
      const [card, fresh] = cards(4, 5)
      const spoken: [string, Date][] = [
        [card.id, minutesAgo(60)],
        ...idsOf(card, 3)
          .slice(0, 3)
          .map((questionId): [string, Date] => [questionId, minutesAgo(30)])
      ]
      expect(partThree([fresh, card], spoken)).toEqual([card.id, fresh.id, fresh.id])
    })
  })

  it('[AC14] prefers new questions, then the nearest difficulty, then the easier, then the ones spoken longest ago', () => {
    const [easy, medium, hard] = (['EASY', 'MEDIUM', 'HARD'] as const).map((difficulty) => unit(1, { difficulty }))
    const first = (level: number, practiced = new Map<string, Date>()) =>
      choiceOf(catalogOf(hard, medium, easy), { level, practiced }).questions(1, 1)[0].unitId
    expect(first(5.5)).toBe(easy.id)
    expect(first(6.5)).toBe(easy.id)
    expect(first(7)).toBe(medium.id)
    const spoken = (item: ReturnType<typeof unit>, days: number) =>
      item.questions.map(({ questionId }) => [questionId, daysAgo(days)] as const)
    expect(first(5.5, new Map(spoken(easy, 9)))).toBe(medium.id)

    const again = [unit(1), unit(1)]
    const practiced = new Map([...spoken(again[0], 5), ...spoken(again[1], 40)])
    expect(choiceOf(catalogOf(...again), { practiced }).questions(1, 1)[0].unitId).toBe(again[1].id)
  })

  it('[AC5, Q1] keeps to the themes, and uses the rest of the catalog when they have nothing left', () => {
    const [inTheme, outside] = [unit(1, { themeId: 'a', questions: 3 }), unit(1, { themeId: 'b', questions: 5 })]
    const catalog = catalogOf(outside, inTheme)
    expect(unitsOf(choiceOf(catalog, { themeIds: ['a'] }).questions(1, 3))).toEqual([inTheme.id])

    const usedQuestionIds = inTheme.questions.slice(0, 2).map((question) => question.questionId)
    const mixed = choiceOf(catalog, { themeIds: ['a'], usedQuestionIds }).questions(1, 3)
    expect(mixed.map((task) => task.unitId)).toEqual([inTheme.id, outside.id, outside.id])

    // Spoken before this stage: still the theme, but not in the last month before the exam
    const practiced = new Map(inTheme.questions.map(({ questionId }) => [questionId, daysAgo(30)]))
    const pick = (isExamMonth: boolean) =>
      choiceOf(catalog, { themeIds: ['a'], practiced, isExamMonth }).questions(1, 1)[0].unitId
    expect(pick(false)).toBe(inTheme.id)
    expect(pick(true)).toBe(outside.id)
  })

  it('gives a question of the open week again only when nothing else is left, and never twice in a session', () => {
    const topic = unit(1, { questions: 3 })
    const usedQuestionIds = [topic.questions[0].questionId]
    const tasks = choiceOf(catalogOf(topic), { usedQuestionIds }).questions(1, 5)
    expect(tasks).toHaveLength(3)
    expect(tasks[2].questionId).toBe(usedQuestionIds[0])
    expect(choiceOf(catalogOf()).session('PART_1', SIZE)).toEqual([])
  })

  it('[AC44] the sample has 3 questions of one topic, and Part 2 and 3 on one cue card', () => {
    const [small, topic, card] = [unit(1, { questions: 2 }), unit(1, { questions: 4 }), unit(2, { questions: 2 })]
    const tasks = choiceOf(catalogOf(small, topic, card), { level: null }).sample([1, 1, 1, 2, 3])
    expect(tasks.map((task) => task.part)).toEqual([1, 1, 1, 2, 3])
    expect(unitsOf(tasks)).toEqual([topic.id, card.id])
    expect(asked(card, 3).map((question) => question.questionId)).toContain(tasks[4].questionId)
    expect(
      choiceOf(catalogOf(topic, card))
        .sample([3])
        .map((task) => task.part)
    ).toEqual([3])
  })
})
