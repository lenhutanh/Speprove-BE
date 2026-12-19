import { describe, expect, it } from 'vitest'
import { countWordSyllables } from './syllable-counter.util'

describe('countWordSyllables', () => {
  it('counts syllables from the full CMUdict dictionary including irregular words', () => {
    expect(countWordSyllables('queue')).toBe(1)
    expect(countWordSyllables('business')).toBe(2)
    expect(countWordSyllables('bureaucracy')).toBe(4)
    expect(countWordSyllables('entrepreneur')).toBe(4)
    expect(countWordSyllables('catastrophe')).toBe(4)
    expect(countWordSyllables('colonel')).toBe(2)
    expect(countWordSyllables('choir')).toBe(2)
    expect(countWordSyllables('genre')).toBe(2)
    expect(countWordSyllables('photography')).toBe(4)
    expect(countWordSyllables('university')).toBe(5)
    expect(countWordSyllables('Wednesday')).toBe(2)
    expect(countWordSyllables('clothes')).toBe(1)
  })

  it('handles contractions, hyphens, fillers, and regular words', () => {
    expect(countWordSyllables("don't")).toBe(1)
    expect(countWordSyllables('don\u2019t')).toBe(1)
    expect(countWordSyllables("teacher's")).toBe(2)
    expect(countWordSyllables('well-known')).toBe(2)
    expect(countWordSyllables('self-improvement')).toBe(4)
    expect(countWordSyllables('um')).toBe(1)
    expect(countWordSyllables('uh')).toBe(1)
    expect(countWordSyllables('hmm')).toBe(1)
    expect(countWordSyllables('worked')).toBe(1)
    expect(countWordSyllables('wanted')).toBe(2)
  })

  it('falls back to heuristics for OOV words and guards prototype keys', () => {
    expect(countWordSyllables('speprove')).toBe(2)
    expect(countWordSyllables('constructor')).toBe(3)
    expect(countWordSyllables('toString')).toBe(2)
    expect(countWordSyllables('valueOf')).toBe(3)
    expect(countWordSyllables('__proto__')).toBe(2)
  })

  it('strips punctuation and returns zero when no letters exist', () => {
    expect(countWordSyllables('business,')).toBe(2)
    expect(countWordSyllables('...')).toBe(0)
    expect(countWordSyllables('')).toBe(0)
  })
})
