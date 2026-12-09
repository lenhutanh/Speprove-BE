import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { GROUP_KIND } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { IGroupRepository } from '~/modules/account/group/group.repository.interface'
import { resetMongo, startMongo, stopMongo } from '../helpers/mongo'
import { setupTestContainer } from '../helpers/test-container'

const groupNamed = (name: string) => ({ name, kind: GROUP_KIND.USER, permissionIds: [] })

async function storedVersion(name: string) {
  const group = (await Group.findOne({ name }).lean()) as { version?: number; __v?: number } | null
  return { version: group?.version, __v: group?.__v }
}

describe('versioning', () => {
  let groups: IGroupRepository

  beforeAll(async () => {
    setupTestContainer()
    groups = container.resolve<IGroupRepository>(TOKENS.IGroupRepository)
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('starts a new document at version 0 and adds one on every repository update', async () => {
    const created = await groups.create(groupNamed('learner'))
    expect(await storedVersion('learner')).toEqual({ version: 0, __v: undefined })

    await groups.updateById(created.id, { description: 'one' })
    await groups.updateOne({ name: 'learner' }, { description: 'two' })
    await groups.updateMany({ name: 'learner' }, { description: 'three' })
    await groups.bulkWrite([{ updateOne: { filter: { name: 'learner' }, update: { description: 'four' } } }])

    expect(await storedVersion('learner')).toEqual({ version: 4, __v: undefined })
  })

  it('starts a document inserted by an upsert at version 1', async () => {
    await groups.updateOne({ name: 'learner' }, { $set: { kind: GROUP_KIND.USER } }, { upsert: true })

    expect((await storedVersion('learner')).version).toBe(1)
  })
})
