import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { updateBodySchema } from '~/core/persistence/base.validation'

describe('base validation', () => {
  const schema = updateBodySchema({ name: z.string().optional() })

  it('requires params.id on updateBodySchema', () => {
    const missingId = schema.safeParse({ params: {}, body: { name: 'test' } })
    expect(missingId.success).toBe(false)

    const valid = schema.safeParse({
      params: { id: '507f1f77bcf86cd799439011' },
      body: { name: 'test' }
    })
    expect(valid.success).toBe(true)
  })
})
