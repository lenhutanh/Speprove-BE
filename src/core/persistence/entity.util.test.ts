import { Types } from 'mongoose'
import { describe, expect, it } from 'vitest'
import { toEntity } from '~/core/persistence/entity.util'

describe('toEntity', () => {
  it('keeps a stored key named __proto__ as data', () => {
    const stored = { _id: new Types.ObjectId(), raw: JSON.parse('{"__proto__":{"score":1},"word":"hello"}') }

    const entity = toEntity(stored)

    expect(Object.keys(entity.raw)).toEqual(['__proto__', 'word'])
    expect(Object.getPrototypeOf(entity.raw)).toBe(Object.prototype)
  })
})
