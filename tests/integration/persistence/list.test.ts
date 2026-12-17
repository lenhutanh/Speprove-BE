import mongoose, { Types } from 'mongoose'
import { z } from 'zod'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { defineList, encodeCursor, LIST_LIMIT } from '~/core/persistence/list'
import { ListItem, ListItemRepository } from './list-item.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'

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

const FILTERED_CATALOG = defineList({
  pagination: 'none',
  cap: 3,
  filters: { code: z.string().optional() },
  searchable: ['name'],
  defaultSort: { field: 'rank', order: 'asc' }
})

const parseCatalog = (query: Record<string, unknown>) => FILTERED_CATALOG.requestSchema.safeParse({ query })

const parse = (query: Record<string, unknown>) => ITEM_LIST.requestSchema.safeParse({ query })

const ITEM_FEED = defineList({
  pagination: 'cursor',
  sortType: 'number',
  defaultSort: { field: 'rank', order: 'desc' }
})

const parseFeed = (fields: Record<string, unknown>) => ITEM_FEED.requestSchema.safeParse({ query: fields })

function planStages(plan: unknown): string[] {
  if (Array.isArray(plan)) return plan.flatMap(planStages)
  if (typeof plan !== 'object' || plan === null) return []
  const stage = (plan as { stage?: string }).stage
  return [...(stage ? [stage] : []), ...Object.values(plan).flatMap(planStages)]
}

describe('list', () => {
  describe('declared lists', () => {
    const items = new ListItemRepository()

    beforeAll(() => startMongo())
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

    it('[AC1] listAll searches a catalog for the text literally', async () => {
      await ListItem.create(['a.b', 'axb', 'A.B2'].map((name, rank) => ({ ownerId: OWNER, rank, name })))

      const found = await items.listAll(FILTERED_CATALOG, parseCatalog({ search: 'a.b' }).data!.query)

      expect(found.map((item) => item.name)).toEqual(['a.b', 'A.B2'])
    })

    it('[AC2] listAll combines a filter with the search and keeps the order of the catalog', async () => {
      await ListItem.create([
        { ownerId: OWNER, rank: 2, name: 'Aria', code: 'f' },
        { ownerId: OWNER, rank: 1, name: 'Ava', code: 'm' },
        { ownerId: OWNER, rank: 3, name: 'Guy', code: 'm' }
      ])

      const male = await items.listAll(FILTERED_CATALOG, parseCatalog({ code: 'm' }).data!.query)
      const maleWithA = await items.listAll(FILTERED_CATALOG, parseCatalog({ code: 'm', search: 'a' }).data!.query)

      expect(male.map((item) => item.name)).toEqual(['Ava', 'Guy'])
      expect(maleWithA.map((item) => item.name)).toEqual(['Ava'])
    })

    it('[AC4] listAll with an empty query or a blank search filters nothing', async () => {
      await ListItem.create([1, 2].map((rank) => ({ ownerId: OWNER, rank })))

      expect(await items.listAll(FILTERED_CATALOG)).toHaveLength(2)
      expect(await items.listAll(FILTERED_CATALOG, parseCatalog({ search: '   ' }).data!.query)).toHaveLength(2)
    })

    it('[AC6] listAll adds its own condition to the query', async () => {
      await ListItem.create([
        { ownerId: OWNER, rank: 1, name: 'Aria' },
        { ownerId: OTHER, rank: 2, name: 'Ava' }
      ])

      const found = await items.listAll(FILTERED_CATALOG, parseCatalog({ search: 'a' }).data!.query, {
        ownerId: OWNER
      })

      expect(found.map((item) => item.name)).toEqual(['Aria'])
    })

    it('[AC6] listAll refuses a key that is not a filter of the catalog', async () => {
      await expect(items.listAll(FILTERED_CATALOG, { format: 'mp3' } as never)).rejects.toThrow(
        'format is not a filter'
      )
    })

    it('[AC5, AC6] listAll still stops when the filtered catalog outgrows its cap', async () => {
      await ListItem.create([1, 2, 3, 4].map((rank) => ({ ownerId: OWNER, rank, name: 'same' })))

      await expect(items.listAll(FILTERED_CATALOG, parseCatalog({ search: 'same' }).data!.query)).rejects.toThrow(
        'more than its cap of 3'
      )
    })
  })

  describe('cursor lists', () => {
    const items = new ListItemRepository()

    beforeAll(() => startMongo())
    afterAll(stopMongo)
    beforeEach(resetMongo)

    it('reads every row exactly once, newest rank first, and ends with an empty cursor', async () => {
      await ListItem.create([3, 3, 3, 2, 2, 1, 1].map((rank) => ({ ownerId: OWNER, rank })))

      const seen: number[] = []
      let cursor: string | null | undefined
      do {
        const page = await items.list(ITEM_FEED, parseFeed({ limit: 3, cursor }).data!.query, { ownerId: OWNER })
        seen.push(...page.data.map((item) => item.rank))
        cursor = page.meta.nextCursor
        expect(page.meta.hasNext).toBe(cursor !== null)
      } while (cursor)

      expect(seen).toEqual([3, 3, 3, 2, 2, 1, 1])
    })

    it('refuses a cursor that is not one of its own', () => {
      const badCursors = [
        'not-a-cursor',
        Buffer.from('{"rank":3}').toString('base64url'),
        encodeCursor('three', new Types.ObjectId().toString()),
        encodeCursor(3, 'not-an-id'),
        Buffer.from(JSON.stringify([2, 3, new Types.ObjectId().toString()])).toString('base64url')
      ]

      for (const cursor of badCursors) expect(parseFeed({ cursor }).success, cursor).toBe(false)
    })

    it('starts the next page at the cursor in the index, without sorting in memory', async () => {
      await ListItem.create(Array.from({ length: 20 }, (_, rank) => ({ ownerId: OWNER, rank })))
      await ListItem.syncIndexes()
      const first = await items.list(ITEM_FEED, parseFeed({ limit: 5 }).data!.query, { ownerId: OWNER })

      const finds: [object, object][] = []
      mongoose.set('debug', (_collection: string, method: string, filter: object, options: object) => {
        if (method === 'find') finds.push([filter, options])
      })
      await items.list(ITEM_FEED, parseFeed({ limit: 5, cursor: first.meta.nextCursor }).data!.query, {
        ownerId: OWNER
      })
      mongoose.set('debug', false)
      const [filter, options] = finds[0]
      const plan = await ListItem.collection.find(filter, options).explain('executionStats')

      expect(planStages(plan.queryPlanner.winningPlan)).toContain('IXSCAN')
      expect(planStages(plan.queryPlanner.winningPlan)).not.toContain('SORT')
      expect(plan.executionStats.totalKeysExamined).toBeLessThanOrEqual(7)
    })
  })
})
