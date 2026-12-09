import mongoose from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { GROUP_KIND } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { IGroupRepository } from '~/modules/account/group/group.repository.interface'
import { resetMongo, startMongo, stopMongo } from '../helpers/mongo'
import { setupTestContainer } from '../helpers/test-container'

const groupNamed = (name: string) => ({ name, kind: GROUP_KIND.USER, permissionIds: [] })

async function storedGroups() {
  const groups = await Group.find().sort({ name: 1 }).lean()
  return groups.map((group) => ({ name: group.name, deleted: group.deletedAt !== null }))
}

describe('transaction runner', () => {
  let transactionRunner: ITransactionRunner
  let groups: IGroupRepository
  let existingId: string

  beforeAll(async () => {
    setupTestContainer()
    transactionRunner = container.resolve<ITransactionRunner>(TOKENS.ITransactionRunner)
    groups = container.resolve<IGroupRepository>(TOKENS.IGroupRepository)
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    const existing = await Group.create(groupNamed('existing'))
    existingId = existing._id.toString()
  })

  it('keeps the writes and returns the result when the work succeeds', async () => {
    const created = await transactionRunner.run(() => groups.create(groupNamed('new')))

    expect(created.name).toBe('new')
    expect(await storedGroups()).toEqual([
      { name: 'existing', deleted: false },
      { name: 'new', deleted: false }
    ])
  })

  it.each([
    ['create', () => groups.create(groupNamed('new'))],
    ['bulkWrite', () => groups.bulkWrite([{ insertOne: { document: groupNamed('new') } }])],
    ['updateOne', () => groups.updateOne({ name: 'existing' }, { description: 'changed' })],
    ['updateMany', () => groups.updateMany({ name: 'existing' }, { description: 'changed' })],
    ['softDelete', () => groups.softDelete(existingId)],
    ['hardDeleteMany', () => groups.hardDeleteMany({ name: 'existing' })]
  ])('undoes %s when the work fails', async (_write, write) => {
    const work = async () => {
      await write()
      throw new Error('work failed')
    }

    await expect(transactionRunner.run(work)).rejects.toThrow('work failed')
    expect(await storedGroups()).toEqual([{ name: 'existing', deleted: false }])
    expect((await Group.findById(existingId).lean())?.description).toBe('')
  })

  it('reads its own writes before they are committed', async () => {
    const seen = await transactionRunner.run(async () => {
      await groups.create(groupNamed('new'))
      return {
        counted: await groups.count({}),
        found: await groups.findOne({ name: 'new' }),
        aggregated: await Group.aggregate<{ total: number }>([{ $count: 'total' }])
      }
    })

    expect(seen.counted).toBe(2)
    expect(seen.found?.name).toBe('new')
    expect(seen.aggregated).toEqual([{ total: 2 }])
  })

  it('joins a run started inside another run, so one failure undoes both', async () => {
    const work = async () => {
      await transactionRunner.run(() => groups.create(groupNamed('inner')))
      throw new Error('outer failed')
    }

    await expect(transactionRunner.run(work)).rejects.toThrow('outer failed')
    expect(await storedGroups()).toEqual([{ name: 'existing', deleted: false }])
  })

  it('refuses to run when Mongoose would not pass the session by itself', async () => {
    mongoose.set('transactionAsyncLocalStorage', false)
    try {
      await expect(transactionRunner.run(() => groups.create(groupNamed('new')))).rejects.toThrow(
        'transactionAsyncLocalStorage'
      )
    } finally {
      mongoose.set('transactionAsyncLocalStorage', true)
    }
    expect(await storedGroups()).toEqual([{ name: 'existing', deleted: false }])
  })
})
