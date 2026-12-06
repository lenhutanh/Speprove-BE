import { z } from 'zod'
import { describe, expect, it } from 'vitest'
import { updateBodySchema } from '~/core/persistence/base.validation'

describe('base validation', () => {
  it.fails('an update schema requires the id of the route', () => {
    const schema = updateBodySchema({ name: z.string() })

    expect(schema.safeParse({ params: {}, body: { name: 'learner' } }).success).toBe(false)
  })
})
