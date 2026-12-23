import { describe, expect, it } from 'vitest'
import { shuffle } from './random.util'

describe('shuffle', () => {
  it('keeps every item and leaves the source untouched', () => {
    const source = [1, 2, 3, 4]
    expect([...shuffle(source)].sort()).toEqual(source)
    expect(source).toEqual([1, 2, 3, 4])
  })

  it('gives the same order for the same random values', () => {
    expect(shuffle(['a', 'b', 'c'], () => 0)).toEqual(['b', 'c', 'a'])
    expect(shuffle(['a', 'b', 'c'], () => 0.99)).toEqual(['a', 'b', 'c'])
  })
})
