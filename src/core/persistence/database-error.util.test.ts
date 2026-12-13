import { describe, expect, it } from 'vitest'
import { duplicateKeyFields, isDuplicateKeyError, isTransientDatabaseError } from './database-error.util'

const withProps = (props: Record<string, unknown>) => Object.assign(new Error('database error'), props)

describe('database errors', () => {
  it('[AC11a] recognizes the duplicate key error', () => {
    expect(isDuplicateKeyError(withProps({ code: 11000 }))).toBe(true)
  })

  it('[AC11a] rejects other errors and values that are not errors as duplicate keys', () => {
    expect(isDuplicateKeyError(withProps({ code: 112 }))).toBe(false)
    expect(isDuplicateKeyError({ code: '11000' })).toBe(false)
    expect(isDuplicateKeyError(new Error('plain'))).toBe(false)
    expect(isDuplicateKeyError(null)).toBe(false)
    expect(isDuplicateKeyError(11000)).toBe(false)
  })

  it('[AC11a] lists the fields of the duplicate key, never its values', () => {
    expect(
      duplicateKeyFields(withProps({ code: 11000, keyPattern: { email: 1 }, keyValue: { email: 'a@b.c' } }))
    ).toEqual(['email'])
    expect(duplicateKeyFields(withProps({ code: 11000 }))).toEqual([])
    expect(duplicateKeyFields(undefined)).toEqual([])
  })

  it('[AC11a] recognizes a query over its time limit and an unreachable database as transient', () => {
    expect(isTransientDatabaseError(withProps({ code: 50 }))).toBe(true)
    expect(isTransientDatabaseError(withProps({ name: 'MongoServerSelectionError' }))).toBe(true)
    expect(isTransientDatabaseError(withProps({ code: 11000 }))).toBe(false)
    expect(isTransientDatabaseError(new Error('plain'))).toBe(false)
    expect(isTransientDatabaseError(null)).toBe(false)
  })
})
