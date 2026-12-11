import { describe, expect, it } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'

describe('error catalog', () => {
  it('every catalog code string is unique', () => {
    const codes = Object.values(ERROR_CODES).map((entry) => entry.code)
    expect(new Set(codes).size).toBe(codes.length)
  })
})
