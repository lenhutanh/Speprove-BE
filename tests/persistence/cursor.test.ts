import mongoose, { Types } from 'mongoose'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { defineList, encodeCursor } from '~/core/persistence/list'
import { ListItem, ListItemRepository } from '../helpers/list-item'
import { resetMongo, startMongo, stopMongo } from '../helpers/mongo'

const OWNER = new Types.ObjectId()

const ITEM_FEED = defineList({
  pagination: 'cursor',
  sortType: 'number',
  defaultSort: { field: 'rank', order: 'desc' }
})

const parse = (fields: Record<string, unknown>) => ITEM_FEED.requestSchema.safeParse({ query: fields })

function planStages(plan: unknown): string[] {
  if (Array.isArray(plan)) return plan.flatMap(planStages)
  if (typeof plan !== 'object' || plan === null) return []
  const stage = (plan as { stage?: string }).stage
  return [...(stage ? [stage] : []), ...Object.values(plan).flatMap(planStages)]
}

describe('cursor lists', () => {
  const items = new ListItemRepository()

  beforeAll(startMongo)
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('reads every row exactly once, newest rank first, and ends with an empty cursor', async () => {
    await ListItem.create([3, 3, 3, 2, 2, 1, 1].map((rank) => ({ ownerId: OWNER, rank })))

    const seen: number[] = []
    let cursor: string | null | undefined
    do {
      const page = await items.list(ITEM_FEED, parse({ limit: 3, cursor }).data!.query, { ownerId: OWNER })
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

    for (const cursor of badCursors) expect(parse({ cursor }).success, cursor).toBe(false)
  })

  it('starts the next page at the cursor in the index, without sorting in memory', async () => {
    await ListItem.create(Array.from({ length: 20 }, (_, rank) => ({ ownerId: OWNER, rank })))
    await ListItem.syncIndexes()
    const first = await items.list(ITEM_FEED, parse({ limit: 5 }).data!.query, { ownerId: OWNER })

    const finds: [object, object][] = []
    mongoose.set('debug', (_collection: string, method: string, filter: object, options: object) => {
      if (method === 'find') finds.push([filter, options])
    })
    await items.list(ITEM_FEED, parse({ limit: 5, cursor: first.meta.nextCursor }).data!.query, { ownerId: OWNER })
    mongoose.set('debug', false)
    const [filter, options] = finds[0]
    const plan = await ListItem.collection.find(filter, options).explain('executionStats')

    expect(planStages(plan.queryPlanner.winningPlan)).toContain('IXSCAN')
    expect(planStages(plan.queryPlanner.winningPlan)).not.toContain('SORT')
    expect(plan.executionStats.totalKeysExamined).toBeLessThanOrEqual(7)
  })
})
