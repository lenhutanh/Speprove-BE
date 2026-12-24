import { describe, expect, it } from 'vitest'
import type { Pace } from '../learning-path.constants'
import { creditsPerWeek, partOfBlock, priceOf, recipeOf } from './recipe.util'
import { PRICES } from '../../../../tests/support/learning-path'

const typesOf = (...args: Parameters<typeof recipeOf>) => recipeOf(...args).map((step) => step.type)

describe('block of 15 minutes', () => {
  it.each(['fluency', 'grammar', 'pronunciation', null] as const)(
    '[AC17] with focus %s answers, then repeats',
    (focus) => {
      expect(typesOf(1, focus)).toEqual(['ANSWER', 'REDO', 'VOCAB'])
      expect(typesOf(2, focus)).toEqual(['ANSWER', 'VOCAB'])
      expect(typesOf(3, focus)).toEqual(['ANSWER', 'REDO', 'VOCAB'])
    }
  )

  it('[AC17] with focus on vocabulary starts with the words', () => {
    expect(typesOf(1, 'lexical')).toEqual(['VOCAB', 'ANSWER', 'ANSWER'])
    expect(typesOf(2, 'lexical')).toEqual(['VOCAB', 'ANSWER'])
    expect(typesOf(3, 'lexical')).toEqual(['VOCAB', 'ANSWER', 'ANSWER'])
  })

  it('[AC16] goes round the three parts from the focus part', () => {
    expect([0, 1, 2, 3].map((index) => partOfBlock(index, 2))).toEqual([2, 3, 1, 2])
  })

  it('[AC47] costs the current price of its tasks', () => {
    expect(priceOf({ type: 'VOCAB', part: 2 }, PRICES)).toBe(0)
    expect(priceOf({ type: 'REDO', part: 3 }, PRICES)).toBe(10)
    expect(priceOf({ type: 'MOCK', part: 1 }, PRICES)).toBe(40)
  })

  it.each<[Pace, number[]]>([
    ['LIGHT', [50, 60, 80, 100, 110]],
    ['NORMAL', [100, 130, 160, 200, 230]],
    ['FAST', [150, 200, 250, 300, 350]]
  ])('[AC47] a week of pace %s costs %j credits with 3 to 7 days', (pace, credits) => {
    expect([3, 4, 5, 6, 7].map((days) => creditsPerWeek(days, pace, PRICES))).toEqual(credits)
  })
})
