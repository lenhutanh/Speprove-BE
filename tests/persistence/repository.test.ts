import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { GROUP_KIND } from '~/modules/account/group/group.constants'
import { IGroupRepository } from '~/modules/account/group/group.repository.interface'
import { Permission } from '~/modules/account/permission/permission.model'
import { resetMongo, startMongo, stopMongo } from '../helpers/mongo'
import { setupTestContainer } from '../helpers/test-container'

describe('base repository', () => {
  let groups: IGroupRepository

  beforeAll(async () => {
    setupTestContainer()
    groups = container.resolve<IGroupRepository>(TOKENS.IGroupRepository)
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('create, findById and updateById return the same shape, with a string id and no _id', async () => {
    const created = await groups.create({ name: 'learner', kind: GROUP_KIND.USER, permissionIds: [] })
    const found = await groups.findById(created.id)
    const updated = await groups.updateById(created.id, { description: 'changed' })

    expect(created).not.toHaveProperty('_id')
    expect(typeof created.id).toBe('string')
    expect(Object.keys(found!).sort()).toEqual(Object.keys(created).sort())
    expect(Object.keys(updated!).sort()).toEqual(Object.keys(created).sort())
  })

  it('a populated reference has a string id and no _id', async () => {
    const permission = await Permission.create({
      name: 'view',
      pCode: 'ACCOUNT:VIEW',
      permissionGroupId: new Types.ObjectId()
    })
    const created = await groups.create(
      { name: 'learner', kind: GROUP_KIND.USER, permissionIds: [permission._id.toString()] },
      { populate: 'permissionIds' }
    )
    const found = await groups.findById(created.id, { populate: 'permissionIds' })

    for (const group of [created, found!]) {
      expect(group.permissionIds).toEqual([
        expect.objectContaining({ id: permission._id.toString(), pCode: 'ACCOUNT:VIEW' })
      ])
      expect(group.permissionIds[0]).not.toHaveProperty('_id')
    }
  })

  it('findMany refuses to read more than MAX_READ documents at once', async () => {
    await expect(groups.findMany({}, { limit: MAX_READ + 1 })).rejects.toThrow(`at most ${MAX_READ}`)
  })

  it.fails('updateMany tells rows that matched from rows that changed', async () => {
    await groups.create({ name: 'learner', kind: GROUP_KIND.USER, permissionIds: [] })

    const result = await groups.updateMany({ name: 'learner' }, { kind: GROUP_KIND.USER })

    expect(result).toEqual({ matched: 1, modified: 0 })
  })

  it.fails('updateMany refuses an empty filter', async () => {
    await groups.create({ name: 'learner', kind: GROUP_KIND.USER, permissionIds: [] })

    await expect(groups.updateMany({}, { description: 'everyone' })).rejects.toThrow()
  })

  it.fails('hardDeleteMany refuses an empty filter', async () => {
    await groups.create({ name: 'learner', kind: GROUP_KIND.USER, permissionIds: [] })

    await expect(groups.hardDeleteMany({})).rejects.toThrow()
  })
})
