import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { GROUP_KIND } from '~/modules/account/group/group.constants'
import { IGroupRepository } from '~/modules/account/group/group.repository.interface'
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

  it.fails('create returns the same shape as a read', async () => {
    const created = await groups.create({ name: 'learner', kind: GROUP_KIND.USER, permissionIds: [] })
    const found = await groups.findById(String(created._id))

    expect(Object.keys(created).sort()).toEqual(Object.keys(found!).sort())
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
