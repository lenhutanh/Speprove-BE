import { describe, expect, it } from 'vitest'
import type { Focus, PathSession, Schedule } from '../learning-path.type'
import { difficultiesFor } from './content-choice.util'
import { totalPrice } from './recipe.util'
import {
  catalogOf,
  choiceOf,
  fullCatalog,
  MON_WED_FRI,
  NOW,
  PRICES,
  session,
  task,
  TODAY,
  unit
} from '../../../../tests/support/learning-path'
import {
  answeredSessions,
  buildPathSessions,
  buildStarterSessions,
  missingSampleParts,
  replaceHidden
} from './week.util'

const DATES = { startDate: TODAY, today: TODAY, now: NOW }
const tasksOf = (sessions: PathSession[]) => sessions.flatMap((item) => item.tasks)
const priceOfWeek = (sessions: PathSession[]) => totalPrice(tasksOf(sessions), PRICES)

const build = (overrides: Partial<Parameters<typeof buildPathSessions>[0]> = {}) =>
  buildPathSessions({
    ...DATES,
    schedule: MON_WED_FRI,
    focus: null,
    examDate: null,
    choice: choiceOf(fullCatalog()),
    prices: PRICES,
    budget: null,
    kept: [],
    ...overrides
  })

describe('week of the path', () => {
  it('[AC16] has one session per study day, with blocks for its pace', () => {
    const sessions = build()

    expect(sessions.map(({ order, date, minutes }) => [order, date, minutes])).toEqual([
      [1, '2026-12-21', 30],
      [2, '2026-12-23', 30],
      [3, '2026-12-25', 30]
    ])
    expect(sessions[0].tasks.map(({ type, part }) => [type, part])).toEqual([
      ['ANSWER', 1],
      ['REDO', 1],
      ['VOCAB', 1],
      ['ANSWER', 2],
      ['VOCAB', 2]
    ])
    const [first, repeat] = sessions[0].tasks
    expect(repeat.questionId).toBe(first.questionId)
    expect(priceOfWeek(sessions)).toBe(100)
    const units = new Set(tasksOf(sessions).map((item) => item.unitId))
    expect(units.size).toBe(6)
  })

  it('[AC16, AC17] starts at the focus part, and answers another question when the focus is vocabulary', () => {
    const focus: Focus = { criterion: 'lexical', part: 3, average: 5 }
    const [first] = build({ focus })

    const [words, answer, other] = first.tasks
    expect([words.type, answer.type, other.type]).toEqual(['VOCAB', 'ANSWER', 'ANSWER'])
    expect(first.tasks[0].part).toBe(3)
    expect(words.questionId).toBe(answer.questionId)
    expect(other.questionId).not.toBe(answer.questionId)
    expect(other.unitId).toBe(answer.unitId)
  })

  it('[AC17] leaves out a vocabulary task without words, and repeats when a unit has one question', () => {
    const focus: Focus = { criterion: 'lexical', part: 1, average: 5 }
    const choice = choiceOf(catalogOf(unit(1, { questions: 1, words: 0 })))
    const [first] = build({ focus, choice, schedule: { studyDays: [1, 3, 5], pace: 'LIGHT' } })
    expect(first.tasks.map((item) => item.type)).toEqual(['ANSWER', 'REDO'])
  })

  it('has no session when the forecast has nothing to offer', () => {
    expect(build({ choice: choiceOf(catalogOf()) })).toEqual([])
  })

  it('[AC20] shortens the first week until it fits the balance', () => {
    const price = (budget: number) => priceOfWeek(build({ budget }))
    expect(price(100)).toBe(100)
    expect(price(99)).toBeLessThanOrEqual(99)
    expect(price(55)).toBeLessThanOrEqual(55)

    const short = build({ budget: 15 })
    expect(priceOfWeek(short)).toBe(15)
    expect(short.map((item) => item.tasks.filter(({ type }) => type === 'ANSWER').length)).toEqual([1, 1, 1])

    const noCredits = build({ budget: 0 })
    expect(noCredits).toHaveLength(3)
    expect(priceOfWeek(noCredits)).toBe(15)
  })

  it('[AC20] removes the second answers first, from the end', () => {
    const sessions = build({ budget: 90 })
    expect(priceOfWeek(sessions)).toBe(90)
    expect(sessions[2].tasks.map(({ type, part }) => [type, part])).not.toContainEqual(['REDO', 3])
    expect(sessions[0].tasks.some((item) => item.type === 'REDO')).toBe(true)
  })

  it('[AC19] in the last 30 days ends with one mock test of the focus part', () => {
    const focus: Focus = { criterion: 'fluency', part: 2, average: 5 }
    const mocks = (examDate: string) =>
      tasksOf(build({ focus, examDate }))
        .filter((item) => item.type === 'MOCK')
        .map((item) => item.mockType)

    expect(mocks('2027-01-20')).toEqual(['mock_p2'])
    expect(mocks('2027-01-21')).toEqual([])
  })

  it('[AC23, AC26] keeps the given sessions and puts the others on the coming study days', () => {
    const schedule: Schedule = { studyDays: [2, 4, 6, 7], pace: 'LIGHT' }
    const done = session('2026-12-21', [task({ doneAt: NOW })], { doneAt: NOW })
    const sessions = build({ schedule, kept: [done], today: '2026-12-22' })
    expect(sessions.map((item) => item.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-26'])
    expect(sessions[0].tasks).toEqual(done.tasks)
    expect(sessions.map((item) => item.minutes)).toEqual([30, 15, 15, 15])
  })

  it('[AC23] uses the missed days when not enough study days are left in the week', () => {
    const sessions = build({ today: '2026-12-25' })
    expect(sessions.map((item) => item.date)).toEqual(['2026-12-21', '2026-12-23', '2026-12-25'])
  })
})

describe('choice of a question', () => {
  it.each([
    [null, ['MEDIUM']],
    [4.5, ['EASY']],
    [5, ['EASY', 'MEDIUM']],
    [6, ['EASY', 'MEDIUM']],
    [6.5, ['MEDIUM', 'HARD']]
  ])('[AC18] a level of %s gets %j', (level, difficulties) => {
    expect(difficultiesFor(level)).toEqual(difficulties)
  })

  it('[AC18] takes new content of the level, then the nearest difficulty, then the oldest practiced', () => {
    const [easy, medium, hard, old, older] = [
      unit(1, { difficulty: 'EASY' }),
      unit(1),
      unit(1, { difficulty: 'HARD' }),
      unit(1, { difficulty: 'EASY' }),
      unit(1, { difficulty: 'HARD' })
    ]
    const practiced = new Map([
      [old.id, new Date('2026-12-10')],
      [older.id, new Date('2026-11-10')]
    ])
    const choice = choiceOf(catalogOf(old, hard, older, medium, easy), { practiced, difficulties: ['EASY'] })

    const taken = Array.from({ length: 6 }, () => choice.block(1, null)[0].unitId)
    expect(taken).toEqual([easy.id, medium.id, hard.id, older.id, old.id, easy.id])
  })

  it('[AC19] ignores the difficulty in the last month', () => {
    const hard = unit(1, { difficulty: 'HARD' })
    const easy = unit(1, { difficulty: 'EASY' })
    const choice = choiceOf(catalogOf(easy, hard), { difficulties: null, practiced: new Map([[easy.id, NOW]]) })
    expect(choice.block(1, null)[0].unitId).toBe(hard.id)
  })
})

describe('starter week', () => {
  const starter = (missing: (1 | 2 | 3)[], studyDays = [1, 3, 5], kept: PathSession[] = []) =>
    buildStarterSessions({ ...DATES, studyDays, missing, kept, choice: choiceOf(fullCatalog()) })
  const partsOf = (sessions: PathSession[]) => sessions.map((item) => item.tasks.map((entry) => entry.part))

  it('[AC37] spreads the level sample over the study days, for 45 credits', () => {
    const sessions = starter([1, 1, 1, 2, 3])
    expect(partsOf(sessions)).toEqual([[1, 1], [1, 2], [3]])
    expect(tasksOf(sessions).every((item) => item.type === 'ANSWER')).toBe(true)
    expect(new Set(tasksOf(sessions).map((item) => item.questionId)).size).toBe(5)
    expect(new Set(tasksOf(sessions).map((item) => item.unitId)).size).toBe(2)
    expect(priceOfWeek(sessions)).toBe(45)
    expect(partsOf(starter([1, 1, 1, 2, 3], [1, 2, 3, 4, 5, 6]))).toEqual([[1], [1], [1], [2], [3]])
  })

  it('[AC37] asks only what is missing', () => {
    expect(missingSampleParts([])).toEqual([1, 1, 1, 2, 3])
    expect(missingSampleParts([3, 1, 1, 1, 1])).toEqual([2])
    expect(partsOf(starter([1, 3]))).toEqual([[1], [3]])
  })

  it('[AC37] keeps the answered questions and asks the rest again', () => {
    const answered = task({ doneAt: NOW })
    const kept = answeredSessions([session(TODAY, [answered, task()]), session('2026-12-23', [task()])], NOW)
    expect(kept).toEqual([session(TODAY, [answered], { doneAt: NOW })])
    expect(starter([2, 3], [1, 3, 5], kept).map((item) => item.date)).toEqual([
      '2026-12-21',
      '2026-12-23',
      '2026-12-25'
    ])
  })
})

describe('hidden questions', () => {
  it('replaces the block of a hidden question, and keeps the other block', () => {
    const [hidden, other] = [task({ unitId: 'a' }), task({ unitId: 'b', part: 2 })]
    const next = replaceHidden(
      session(TODAY, [hidden, { ...hidden, id: 'redo', type: 'REDO' }, other]),
      [hidden.questionId!],
      choiceOf(fullCatalog()),
      null
    )
    expect(next.tasks.map((item) => item.type)).toEqual(['ANSWER', 'REDO', 'VOCAB', 'ANSWER'])
    expect(next.tasks[0].unitId).not.toBe('a')
    expect(next.tasks[3]).toEqual(other)
  })

  it('drops what is left of a block that was already answered, so the session can be finished', () => {
    const answered = task({ unitId: 'a', doneAt: NOW })
    const redo = { ...answered, id: 'redo', type: 'REDO' as const, doneAt: null }
    const next = replaceHidden(session(TODAY, [answered, redo]), [answered.questionId!], choiceOf(fullCatalog()), null)
    expect(next.tasks).toEqual([answered])
  })
})
