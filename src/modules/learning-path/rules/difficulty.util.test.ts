import { describe, expect, it } from 'vitest'
import { difficultiesFor, isSuitable } from './difficulty.util'

describe('difficulty of the questions', () => {
  it.each([
    [null, ['MEDIUM']],
    [4.5, ['EASY']],
    [5, ['EASY', 'MEDIUM']],
    [6.5, ['EASY', 'MEDIUM']],
    [7, ['MEDIUM', 'HARD']]
  ])('[AC14] at band %s it is %o', (band, difficulties) => {
    expect(difficultiesFor(band)).toEqual(difficulties)
  })

  it('[AC5] leaves out only hard content below band 5.0', () => {
    expect([4.5, 5, 6.5, 7].map((band) => isSuitable(band, 'HARD'))).toEqual([false, true, true, true])
    expect(isSuitable(8, 'EASY')).toBe(true)
  })
})
