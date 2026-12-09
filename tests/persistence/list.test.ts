import { Types } from 'mongoose'
import { z } from 'zod'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { defineList, LIST_LIMIT } from '~/core/persistence/list'
import { ListItem, ListItemRepository } from '../helpers/list-item'
import { resetMongo, startMongo, stopMongo } from '../helpers/mongo'

const OWNER = new Types.ObjectId()
const OTHER = new Types.ObjectId()

const ITEM_LIST = defineList({
  pagination: 'offset',
  filters: { code: z.string().optional(), ownerId: z.string().optional() },
  searchable: ['name'],
  sortable: ['rank', 'createdAt'],
  defaultSort: { field: 'rank', order: 'desc' }
})

const CATALOG = defineList({ pagination: 'none', cap: 3, defaultSort: { field: 'rank', order: 'asc' } })

const parse = (query: Record<string, unknown>) => ITEM_LIST.requestSchema.safeParse({ query })

describe('declared lists', () => {
  const items = new ListItemRepository()

  beforeAll(startMongo)
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('reads every row exactly once across pages when the sorted values are equal', async () => {
    await ListItem.create(Array.from({ length: 9 }, () => ({ ownerId: OWNER, rank: 1 })))

    const seen: string[] = []
    for (const page of [1, 2, 3]) {
      const result = await items.list(ITEM_LIST, parse({ page, limit: 3 }).data!.query)
      seen.push(...result.data.map((item) => item.id))
    }

    expect(new Set(seen).size).toBe(9)
  })

  it('answers the page with its meta', async () => {
    await ListItem.create(Array.from({ length: 5 }, (_, rank) => ({ ownerId: OWNER, rank })))

    const result = await items.list(ITEM_LIST, parse({ page: 2, limit: 2 }).data!.query)

    expect(result.data.map((item) => item.rank)).toEqual([2, 1])
    expect(result.meta).toEqual({ page: 2, limit: 2, total: 5, totalPages: 3, hasNext: true, hasPrev: true })
  })

  it('sorts by a declared field in the asked order', async () => {
    await ListItem.create([3, 1, 2].map((rank) => ({ ownerId: OWNER, rank })))

    const result = await items.list(ITEM_LIST, parse({ sortBy: 'rank', sortOrder: 'asc' }).data!.query)

    expect(result.data.map((item) => item.rank)).toEqual([1, 2, 3])
  })

  it('filters on a declared field with the text it was given', async () => {
    await ListItem.create(['007', '7'].map((code, rank) => ({ ownerId: OWNER, rank, code })))

    const { data } = await items.list(ITEM_LIST, parse({ code: '007' }).data!.query)

    expect(data.map((item) => item.code)).toEqual(['007'])
  })

  it('keeps the condition of the server when the client filters or searches', async () => {
    await ListItem.create([
      { ownerId: OWNER, rank: 1, name: 'room one' },
      { ownerId: OTHER, rank: 2, name: 'room two' }
    ])

    const filtered = await items.list(ITEM_LIST, parse({ ownerId: OTHER.toString() }).data!.query, { ownerId: OWNER })
    const searched = await items.list(ITEM_LIST, parse({ search: 'room' }).data!.query, { ownerId: OWNER })

    expect(filtered.data).toHaveLength(0)
    expect(searched.data.map((item) => item.name)).toEqual(['room one'])
  })

  it('searches for the text literally', async () => {
    await ListItem.create(['a.b', 'axb'].map((name, rank) => ({ ownerId: OWNER, rank, name })))

    const { data } = await items.list(ITEM_LIST, parse({ search: 'a.b' }).data!.query)

    expect(data.map((item) => item.name)).toEqual(['a.b'])
  })

  it('refuses a sortBy outside the list and a limit above LIST_LIMIT', () => {
    expect(parse({ sortBy: 'code' }).success).toBe(false)
    expect(parse({ limit: LIST_LIMIT + 1 }).success).toBe(false)
    expect(parse({ limit: LIST_LIMIT }).success).toBe(true)
  })

  it('drops the keys the list does not declare', () => {
    expect(parse({ format: 'mp3', rank_gte: '1' }).data!.query).toEqual({ page: 1, limit: 12 })
  })

  it('gives no search or sort to a list that does not declare them', () => {
    const query = CATALOG.requestSchema.parse({ query: { search: 'a', sortBy: 'rank', page: 2 } }).query

    expect(query).toEqual({})
  })

  it('refuses a filter or a sort field outside the list from a caller that skips the schema', async () => {
    await expect(items.list(ITEM_LIST, { format: 'mp3' } as never)).rejects.toThrow('format is not a filter')
    await expect(items.list(ITEM_LIST, { sortBy: 'code' })).rejects.toThrow('code is not a sort field')
  })

  it('listAll reads a catalog in its order and stops when it outgrows its cap', async () => {
    await ListItem.create([3, 1, 2].map((rank) => ({ ownerId: OWNER, rank })))
    expect((await items.listAll(CATALOG)).map((item) => item.rank)).toEqual([1, 2, 3])

    await ListItem.create({ ownerId: OWNER, rank: 4 })
    await expect(items.listAll(CATALOG)).rejects.toThrow('more than its cap of 3')
  })
})
