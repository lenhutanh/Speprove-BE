import { describe, expect, it } from 'vitest'
import { countWordSyllables } from './syllable-counter.util'

describe('countWordSyllables', () => {
  it('returns accurate syllable counts for irregular words in the CMUdict table', () => {
    expect(countWordSyllables('queue')).toBe(1)
    expect(countWordSyllables('business')).toBe(2)
    expect(countWordSyllables('comfortable')).toBe(3)
    expect(countWordSyllables('photography')).toBe(4)
    expect(countWordSyllables('university')).toBe(5)
    expect(countWordSyllables('Wednesday')).toBe(2)
    expect(countWordSyllables('clothes')).toBe(1)
  })

  it('handles regular words and inflection fallbacks', () => {
    expect(countWordSyllables('cat')).toBe(1)
    expect(countWordSyllables('table')).toBe(2)
    expect(countWordSyllables('worked')).toBe(1)
    expect(countWordSyllables('wanted')).toBe(2)
    expect(countWordSyllables('um')).toBe(1)
    expect(countWordSyllables('uh')).toBe(1)
  })

  it('strips punctuation and returns zero when no letters exist', () => {
    expect(countWordSyllables('business,')).toBe(2)
    expect(countWordSyllables('...')).toBe(0)
    expect(countWordSyllables('')).toBe(0)
  })
})
