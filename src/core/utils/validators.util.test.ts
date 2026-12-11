import { describe, expect, it } from 'vitest'
import { passwordSchema, requiredString } from '~/core/utils/validators.util'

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
})
