import { describe, expect, it } from 'vitest'
import { QueryBuilder } from '~/core/persistence/query.builder'

describe('list filters', () => {
  it.fails('a string filter keeps its text', () => {
    const { filter } = new QueryBuilder().applyFilters({ code: '007', label: 'true', hex: '0x10' }).build()

    expect(filter).toEqual({ code: { $eq: '007' }, label: { $eq: 'true' }, hex: { $eq: '0x10' } })
  })

  it.fails('a field named format is not a date', () => {
    const { filter } = new QueryBuilder().applyFilters({ format: '2026-01-01' }).build()

    expect(filter).toEqual({ format: { $eq: '2026-01-01' } })
  })

  it.fails('a range filter casts its value like an equal filter', () => {
    const equal = new QueryBuilder().where('createdAt', '2026-01-01').build().filter
    const range = new QueryBuilder().whereGt('createdAt', '2026-01-01').build().filter

    expect(range.createdAt.$gt).toEqual(equal.createdAt.$eq)
  })

  it.fails('or() keeps the condition of search', () => {
    const { filter } = new QueryBuilder()
      .search(['name'], 'room')
      .or([{ isPrivate: false }])
      .build()

    expect(JSON.stringify(filter)).toContain('"$regex":"room"')
  })
})
