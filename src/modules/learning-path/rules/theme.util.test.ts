import { describe, expect, it } from 'vitest'
import { catalogOf, unit } from '../../../../tests/support/learning-path'
import type { PathPrices } from '../learning-path.type'
import { sessionSizeOf } from './split.util'
import { creditsPerWeek, pickThemes } from './theme.util'

const NEEDS = { part1: 8, cueCards: 2, part3: 5 }
const themeOf = (id: string) => ({ id, name: `Theme ${id}` })
const fullTheme = (themeId: string) => [
  unit(1, { themeId, questions: 8 }),
  unit(2, { themeId, questions: 3 }),
  unit(2, { themeId, questions: 3 })
]
const smallTheme = (themeId: string) => [unit(1, { themeId, questions: 3 }), unit(2, { themeId, questions: 2 })]

const catalog = (units: Record<string, ReturnType<typeof unit>[]>, order = Object.keys(units)) => ({
  ...catalogOf(...Object.values(units).flat()),
  themes: order.map(themeOf)
})
const pick = (source: ReturnType<typeof catalog>, options: Partial<Parameters<typeof pickThemes>[0]> = {}) => {
  const choice = pickThemes({
    catalog: source,
    practiced: new Map(),
    learnedThemeIds: [],
    themeRound: 1,
    needs: NEEDS,
    band: 5.5,
    ...options
  })
  return { ...choice, themes: choice.themes.map((theme) => theme.id) }
}

describe('themes of a stage', () => {
  it('[AC4] takes the first theme that was not learned yet, in the given order', () => {
    const source = catalog({ a: fullTheme('a'), b: fullTheme('b'), c: fullTheme('c') }, ['b', 'a', 'c'])
    expect(pick(source).themes).toEqual(['b'])
    expect(pick(source, { learnedThemeIds: ['b'] }).themes).toEqual(['a'])
  })

  it('[AC5] joins small neighbours until the stage is full, at most 3, and passes over a theme without content', () => {
    const units = { a: smallTheme('a'), empty: [], b: smallTheme('b'), c: smallTheme('c'), d: fullTheme('d') }
    expect(pick(catalog(units)).themes).toEqual(['a', 'b', 'c'])
    expect(pick(catalog({ a: smallTheme('a'), d: fullTheme('d'), e: fullTheme('e') })).themes).toEqual(['a', 'd'])
  })

  it('[AC5] counts only questions that were not practiced in the first round, and only suitable ones', () => {
    const [topic, ...cards] = fullTheme('a')
    const practiced = new Map(topic.questions.map(({ questionId }) => [questionId, new Date()]))
    const source = catalog({ a: [topic, ...cards], b: fullTheme('b') })
    expect(pick(source, { practiced }).themes).toEqual(['a', 'b'])
    expect(pick(source, { practiced, themeRound: 2 }).themes).toEqual(['a'])

    const hard = catalog({
      a: [unit(1, { themeId: 'a', questions: 8, difficulty: 'HARD' }), ...cards],
      b: fullTheme('b')
    })
    expect(pick(hard, { band: 5 }).themes).toEqual(['a'])
    expect(pick(hard, { band: 4.5 }).themes).toEqual(['a', 'b'])
  })

  it('[AC4] starts the order again after the last theme', () => {
    const source = catalog({ a: fullTheme('a'), b: fullTheme('b') })
    expect(pick(source, { learnedThemeIds: ['a', 'b'] })).toEqual({
      themes: ['a'],
      learnedThemeIds: [],
      themeRound: 2
    })
  })

  it('[AC5] has no theme when no content is grouped', () => {
    expect(pick({ ...catalogOf(unit(1), unit(2)), themes: [themeOf('a')] })).toMatchObject({
      themes: [],
      themeRound: 1
    })
  })

  it('[AC12] gives one Part 1 question less below band 5.0', () => {
    expect(sessionSizeOf('NORMAL', 4.5)).toEqual({ 1: 3, 2: 1, 3: 3 })
    expect(sessionSizeOf('NORMAL', 5)).toEqual({ 1: 4, 2: 1, 3: 3 })
  })

  it('[AC5, AC7] spreads the credits of a stage over the weeks it takes', () => {
    const prices = { practice: { 1: 1, 2: 3, 3: 2 }, fullTest: 100 } as PathPrices
    const creditsOf = (days: number, band: number) =>
      creditsPerWeek({ pace: 'NORMAL', studyDays: Array.from({ length: days }, (_, index) => index + 1) }, band, prices)
    // 8 x 1 + 3 x 3 + 6 x 2 = 29 credits in 10 sessions
    expect(creditsOf(5, 5.5)).toBe(15)
    expect(creditsOf(3, 5.5)).toBe(9)
    // 12 x 1 + 2 x 3 + 3 x 2 = 24
    expect(creditsOf(5, 4.5)).toBe(12)
  })
})
