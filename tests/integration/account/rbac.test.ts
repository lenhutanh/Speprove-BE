import request from 'supertest'
import { Types } from 'mongoose'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { PermissionGroup } from '~/modules/account/permission-group/permission-group.model'
import { Permission } from '~/modules/account/permission/permission.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

describe('RBAC API (Group, Permission, PermissionGroup)', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    app = createApp()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('[AC4] GET /api/v1/group and GET /api/v1/permission-group return lists and enforce permissions', async () => {
    const pg = await PermissionGroup.create({ name: 'Account Management' })
    await Group.create({ name: 'Editor', permissionIds: [] })

    const noPermGroup = await request(app)
      .get('/api/v1/group')
      .set({ Authorization: `Bearer ${accessTokenFor([])}` })
    expect(noPermGroup.status).toBe(403)

    const groupList = await request(app)
      .get('/api/v1/group')
      .set({ Authorization: `Bearer ${accessTokenFor(['GROUP:LIST'])}` })
    expect(groupList.status).toBe(200)
    expect(groupList.body.data).toHaveLength(1)
    expect(groupList.body.data[0]).not.toHaveProperty('kind')

    const pgList = await request(app)
      .get('/api/v1/permission-group')
      .set({ Authorization: `Bearer ${accessTokenFor(['PERMISSION_GROUP:LIST'])}` })
    expect(pgList.status).toBe(200)
    expect(pgList.body.data).toHaveLength(1)
    expect(pgList.body.data[0].id).toBe(pg._id.toString())
  })

  it('[AC6] GroupService validates permissionIds and blocks deleting system or in-use groups', async () => {
    const pg = await PermissionGroup.create({ name: 'Users' })
    const perm = await Permission.create({
      name: 'List Users',
      code: 'ACCOUNT:LIST',
      permissionGroupId: pg._id
    })

    const badGroup = await request(app)
      .post('/api/v1/group')
      .set({ Authorization: `Bearer ${accessTokenFor(['GROUP:CREATE'])}` })
      .send({ name: 'Bad Group', permissionIds: [new Types.ObjectId().toString()] })
    expect(badGroup.status).toBe(404)

    const created = await request(app)
      .post('/api/v1/group')
      .set({ Authorization: `Bearer ${accessTokenFor(['GROUP:CREATE'])}` })
      .send({ name: 'Support', permissionIds: [perm._id.toString()] })
    expect(created.status).toBe(201)
    expect(created.body.data.permissions).toEqual(['ACCOUNT:LIST'])

    await Account.create({
      fullName: 'Support User',
      email: 'support@example.com',
      groupId: created.body.data.id,
      status: ACCOUNT_STATUS.ACTIVE
    })

    const deleteInUse = await request(app)
      .delete(`/api/v1/group/${created.body.data.id}`)
      .set({ Authorization: `Bearer ${accessTokenFor(['GROUP:DELETE'])}` })
    expect(deleteInUse.status).toBe(409)

    const sysGroup = await Group.create({ name: GROUP_NAME.USER, permissionIds: [] })
    const deleteSys = await request(app)
      .delete(`/api/v1/group/${sysGroup._id}`)
      .set({ Authorization: `Bearer ${accessTokenFor(['GROUP:DELETE'])}` })
    expect(deleteSys.status).toBe(400)
  })

  it('[AC6] Permission normalizes code, pulls from groups on delete, and PermissionGroup blocks delete when in use', async () => {
    const pg = await PermissionGroup.create({ name: 'Billing' })

    const missingPg = await request(app)
      .post('/api/v1/permission')
      .set({ Authorization: `Bearer ${accessTokenFor(['PERMISSION:CREATE'])}` })
      .send({ name: 'Bad Perm', code: 'billing:view', permissionGroupId: new Types.ObjectId().toString() })
    expect(missingPg.status).toBe(404)

    const createdPerm = await request(app)
      .post('/api/v1/permission')
      .set({ Authorization: `Bearer ${accessTokenFor(['PERMISSION:CREATE'])}` })
      .send({ name: 'View Billing', code: '  billing:view  ', permissionGroupId: pg._id.toString() })
    expect(createdPerm.status).toBe(201)
    expect(createdPerm.body.data.code).toBe('BILLING:VIEW')

    const group = await Group.create({ name: 'Finance', permissionIds: [createdPerm.body.data.id] })

    const deletePgInUse = await request(app)
      .delete(`/api/v1/permission-group/${pg._id}`)
      .set({ Authorization: `Bearer ${accessTokenFor(['PERMISSION_GROUP:DELETE'])}` })
    expect(deletePgInUse.status).toBe(409)

    const deletePerm = await request(app)
      .delete(`/api/v1/permission/${createdPerm.body.data.id}`)
      .set({ Authorization: `Bearer ${accessTokenFor(['PERMISSION:DELETE'])}` })
    expect(deletePerm.status).toBe(200)

    const refreshedGroup = await Group.findById(group._id)
    expect(refreshedGroup?.permissionIds).toHaveLength(0)

    const deletePgNow = await request(app)
      .delete(`/api/v1/permission-group/${pg._id}`)
      .set({ Authorization: `Bearer ${accessTokenFor(['PERMISSION_GROUP:DELETE'])}` })
    expect(deletePgNow.status).toBe(200)
  })
})
