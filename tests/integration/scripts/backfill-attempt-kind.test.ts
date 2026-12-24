import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { backfillAttemptKind } from '~/scripts/backfill-attempt-kind'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { attempt, id, vn } from '../stats/stats.fixtures'

const AT = '2026-12-01T08:00:00'
const kinds = async () => (await Attempt.find().sort({ userId: 1 }).lean()).map((item) => item.kind)

describe('[learning-path AC35] backfill of the kind of an answer', () => {
  beforeAll(async () => {
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await Attempt.collection.insertMany([
      attempt(1, AT),
      attempt(2, AT, { mockTestId: id(900), order: 1 }),
      attempt(3, AT, { mockTestId: id(901), order: 1, kind: 'LEVEL_TEST' })
    ])
    await Attempt.collection.updateMany({ kind: { $ne: 'LEVEL_TEST' } }, { $unset: { kind: '' } })
  })

  it('only counts without apply', async () => {
    expect(await backfillAttemptKind({ apply: false })).toEqual({ PRACTICE: 1, MOCK_TEST: 1 })
    expect(await kinds()).toEqual([undefined, undefined, 'LEVEL_TEST'])
  })

  it('sets the missing kinds only, keeps updatedAt, and has nothing to do the second time', async () => {
    expect(await backfillAttemptKind({ apply: true })).toEqual({ PRACTICE: 1, MOCK_TEST: 1 })

    expect(await kinds()).toEqual(['PRACTICE', 'MOCK_TEST', 'LEVEL_TEST'])
    expect(await Attempt.countDocuments({ updatedAt: vn(AT) })).toBe(3)
    expect(await backfillAttemptKind({ apply: true })).toEqual({ PRACTICE: 0, MOCK_TEST: 0 })
  })
})
