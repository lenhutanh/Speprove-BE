import { describe, expect, it } from 'vitest'
import { catalogOf, choiceOf, NOW, unit } from '../../../../tests/support/learning-path'
import type { PlannedTask } from '../learning-path.type'
import { SESSION_SIZES } from '../learning-path.constants'
import { addDays, startOfDay } from './day.util'
import { difficultiesFor } from './difficulty.util'

const SIZE = SESSION_SIZES.NORMAL
const unitsOf = (tasks: PlannedTask[]) => [...new Set(tasks.map((task) => task.unitId))]
const daysAgo = (count: number) => startOfDay(addDays('2026-12-21', -count))
const asked = (item: ReturnType<typeof unit>, part: number) =>
  item.questions.filter((question) => question.part === part)

describe('questions of a session', () => {
  it('[AC14] the difficulty follows the learning band', () => {
    expect([null, 4.5, 5, 6, 6.5].map(difficultiesFor)).toEqual([
      ['MEDIUM'],
      ['EASY'],
      ['EASY', 'MEDIUM'],
      ['EASY', 'MEDIUM'],
      ['MEDIUM', 'HARD']
    ])
  })

  it('[AC12, AC13] Part 1 finishes one topic before it takes the next', () => {
    const [first, second] = [unit(1, { questions: 3, difficulty: 'EASY' }), unit(1, { questions: 5 })]
    const tasks = choiceOf(catalogOf(second, first)).session('PART_1', SIZE)
    expect(tasks.map((task) => task.unitId)).toEqual([first.id, first.id, first.id, second.id])
    expect(tasks.every((task) => task.type === 'ANSWER' && task.part === 1)).toBe(true)
  })

  it('[AC12, AC13] Part 2 takes a cue card with enough Part 3 questions, and only questions of that card', () => {
    const [small, card] = [unit(2, { questions: 1 }), unit(2, { questions: 4 })]
    const tasks = choiceOf(catalogOf(small, card)).session('PART_2', SESSION_SIZES.FAST)
    expect(tasks.map((task) => task.part)).toEqual([2, 3, 3])
    expect(unitsOf(tasks)).toEqual([card.id])
    expect(
      choiceOf(catalogOf(card))
        .session('PART_2', SESSION_SIZES.LIGHT)
        .map((task) => task.part)
    ).toEqual([2])
  })

  it('[AC13] separate Part 3 goes on with the cards spoken in the stage, then takes another card of the themes', () => {
    const [twoLeft, oneLeft] = [unit(2, { questions: 2, themeId: 'a' }), unit(2, { questions: 1, themeId: 'a' })]
    const [fresh, outside] = [unit(2, { questions: 5, themeId: 'a' }), unit(2, { questions: 5, themeId: 'b' })]
    const practiced = new Map([twoLeft, oneLeft].map((card) => [card.id, NOW]))
    const choice = choiceOf(catalogOf(outside, fresh, oneLeft, twoLeft), { practiced, themeIds: ['a'] })
    const tasks = choice.session('PART_3', SESSION_SIZES.FAST)
    expect(tasks.map((task) => task.unitId)).toEqual([twoLeft.id, twoLeft.id, oneLeft.id, fresh.id])
  })

  it('[learning-path-v2 AC48] goes round all open questions of the theme, the suitable difficulty first', () => {
    const topics = [1, 2].map(() => unit(1, { questions: 2, themeId: 'a', difficulty: 'EASY' }))
    const harder = unit(1, { questions: 1, themeId: 'a', difficulty: 'HARD' })
    const others = [unit(1, { themeId: 'b', difficulty: 'EASY' }), unit(2, { themeId: 'a', difficulty: 'EASY' })]
    const inTheme = [...topics, harder].flatMap(({ id, questions }) =>
      questions.map(({ questionId }) => ({ part: 1 as const, unitId: id, questionId }))
    )
    const spoken = inTheme[1].questionId

    let shown = inTheme[0]
    const seen = Array.from({ length: 4 }, () => {
      const usedQuestionIds = [spoken, shown.questionId]
      const [next] = choiceOf(catalogOf(...others, harder, ...topics), {
        usedQuestionIds,
        themeIds: ['a'],
        level: 5
      }).swap(shown, 0)
      shown = { part: 1, unitId: next.unitId!, questionId: next.questionId! }
      return shown.questionId
    })
    const open = inTheme.map(({ questionId }) => questionId).filter((id) => id !== spoken)
    expect([...seen].sort()).toEqual([...open].sort())
    expect(seen.at(-1)).toBe(open[0])
    const beforeHarder = seen.indexOf(harder.questions[0].questionId)
    expect(beforeHarder).toBe(2)

    const usedQuestionIds = inTheme.map(({ questionId }) => questionId)
    expect(choiceOf(catalogOf(...others, harder, ...topics), { usedQuestionIds }).swap(shown, 0)).toEqual([])
  })

  it('[learning-path-v2 AC48] swaps a cue card only for one that has as many Part 3 questions', () => {
    const [current, small, big] = [3, 1, 2].map((questions) => unit(2, { questions, themeId: 'a' }))
    const choice = (...units: ReturnType<typeof unit>[]) =>
      choiceOf(catalogOf(...units), { usedQuestionIds: [current.id], themeIds: ['a'] })
    const tasks = choice(current, small, big).swap({ part: 2, unitId: current.id, questionId: current.id }, 2)
    expect(tasks.map(({ part, unitId }) => [part, unitId])).toEqual([
      [2, big.id],
      [3, big.id],
      [3, big.id]
    ])
    expect(choice(current, small).swap({ part: 2, unitId: current.id, questionId: current.id }, 2)).toEqual([])
  })

  it('[AC14] prefers new questions, then the nearest difficulty, then the easier, then the ones spoken longest ago', () => {
    const [easy, medium, hard] = (['EASY', 'MEDIUM', 'HARD'] as const).map((difficulty) => unit(1, { difficulty }))
    const first = (level: number, practiced = new Map<string, Date>()) =>
      choiceOf(catalogOf(hard, medium, easy), { level, practiced }).questions(1, 1)[0].unitId
    expect(first(5.5)).toBe(easy.id)
    expect(first(6.5)).toBe(medium.id)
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
