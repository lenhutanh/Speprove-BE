import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { STATUS } from '~/core/persistence/status.constants'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { GROUP_KIND } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { startMongo, stopMongo } from '../helpers/mongo'
import { setupTestContainer } from '../helpers/test-container'
import { accessTokenFor } from '../helpers/tokens'

const ACCOUNT_COUNT = 15

describe('GET /api/v1/account', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    app = createApp()
    await startMongo()
    const group = await Group.create({ name: 'learner', kind: GROUP_KIND.USER, permissionIds: [] })
    await Account.create(
      Array.from({ length: ACCOUNT_COUNT }, (_, row) => ({
        username: `learner${row}`,
        email: `learner${row}@example.com`,
        groupId: group._id,
        status: STATUS.ACTIVE
      }))
    )
  })
  afterAll(stopMongo)

  it.fails('answers one page, not every account', async () => {
    const res = await request(app)
      .get('/api/v1/account')
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:VIEW:ALL'])}` })

    expect(res.status).toBe(200)
    expect(res.body.data.length).toBeLessThan(ACCOUNT_COUNT)
    expect(res.body.meta.total).toBe(ACCOUNT_COUNT)
  })
})
