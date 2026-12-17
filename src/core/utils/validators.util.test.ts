import { describe, expect, it } from 'vitest'
import { duplicateIndexes, hasAtMostDecimals, passwordSchema, requiredString } from '~/core/utils/validators.util'

describe('validators', () => {
  it('rejects whitespace-only strings in requiredString', () => {
    const strSchema = requiredString(1, 50)
    expect(strSchema.safeParse('   ').success).toBe(false)
    const trimmed = strSchema.safeParse('  hello  ')
    expect(trimmed.success).toBe(true)
    if (trimmed.success) expect(trimmed.data).toBe('hello')
  })

  it('rejects passwords exceeding 72 UTF-8 bytes', () => {
    const ascii73 = 'Abc12345' + 'a'.repeat(65)
    expect(passwordSchema.safeParse(ascii73).success).toBe(false)

    const utf8Over72 = 'Abc12345' + 'é'.repeat(33)
    expect(Buffer.byteLength(utf8Over72, 'utf8')).toBeGreaterThan(72)
    expect(passwordSchema.safeParse(utf8Over72).success).toBe(false)

    expect(passwordSchema.safeParse('Str0ng!Pass').success).toBe(true)
  })

  it('[AC5a] accepts numbers with at most the given decimals, despite float noise', () => {
    expect(hasAtMostDecimals(1, 2)).toBe(true)
    expect(hasAtMostDecimals(1.2, 2)).toBe(true)
    expect(hasAtMostDecimals(1.23, 2)).toBe(true)
    expect(hasAtMostDecimals(0.1 + 0.2, 1)).toBe(true)
    expect(hasAtMostDecimals(1.1 * 1.1, 2)).toBe(true)
    expect(hasAtMostDecimals(1.15, 2)).toBe(true)
    expect(hasAtMostDecimals(-0.75, 2)).toBe(true)
  })

  it('[AC5a] rejects numbers with more decimals than allowed', () => {
    expect(hasAtMostDecimals(1.234, 2)).toBe(false)
    expect(hasAtMostDecimals(5.5, 0)).toBe(false)
    expect(hasAtMostDecimals(Number.NaN, 2)).toBe(false)
  })

  it('finds the index of every value that repeats an earlier one by its key', () => {
    expect(duplicateIndexes(['a', 'b', 'A', 'c', 'a'], (value) => value.toLowerCase())).toEqual([2, 4])
    expect(duplicateIndexes([], (value) => value)).toEqual([])
    expect(duplicateIndexes(['a', 'b'], (value) => value)).toEqual([])
  })
})
