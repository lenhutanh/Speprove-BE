import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { PermissionGroup } from '~/modules/account/permission-group/permission-group.model'
import { Permission } from '~/modules/account/permission/permission.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const as = (permissions: string[], isSuperAdmin = false) => ({
  Authorization: `Bearer ${accessTokenFor(permissions, isSuperAdmin)}`
})

const HIDDEN_KEYS = ['_id', '__v', 'deletedAt', 'deletedBy', 'permissionGroupId']
const MISSING_ID = '64b0000000000000000000aa'

describe('Permission and permission group API', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    app = createApp()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  const newGroup = (name: string) => PermissionGroup.create({ name })
  const newPermission = (code: string, groupId: unknown) =>
    Permission.create({ name: `Name of ${code}`, code, permissionGroupId: groupId })

  describe('permission group', () => {
    it('[AC14] lists each group with its permissions and hides the database fields', async () => {
      const group = await newGroup('Nội dung')
      const perm = await newPermission('TOPIC:LIST', group._id)

      await Group.create({ name: 'Editor', permissionIds: [perm._id] })

      const res = await request(app)
        .get('/api/v1/permission-group')
        .set(as(['PERMISSION_GROUP:LIST']))

      expect(res.status).toBe(200)
      expect(res.body.data).toEqual([
        {
          id: group.id,
          name: 'Nội dung',
          permissions: [
            { id: perm.id, code: 'TOPIC:LIST', name: 'Name of TOPIC:LIST', description: '', inUse: true, groupCount: 1 }
          ]
        }
      ])
      HIDDEN_KEYS.forEach((key) => expect(res.body.data[0]).not.toHaveProperty(key))
    })

    it('[AC14] creates a group, refuses a duplicate name and a short name', async () => {
      const send = (name: string) =>
        request(app)
          .post('/api/v1/permission-group')
          .set(as(['PERMISSION_GROUP:CREATE']))
          .send({ name })

      const created = await send('Báo cáo')
      expect(created.status).toBe(201)
      expect(created.body.data).toEqual({ id: expect.any(String), name: 'Báo cáo', permissions: [] })
      expect((await send('Báo cáo')).status).toBe(409)
      expect((await send('ab')).status).toBe(422)
    })

    it('[AC14] renames a group', async () => {
      const group = await newGroup('Báo cáo')

      const res = await request(app)
        .put(`/api/v1/permission-group/${group.id}`)
        .set(as(['PERMISSION_GROUP:UPDATE']))
        .send({ name: 'Thống kê' })

      expect(res.status).toBe(200)
      expect(res.body.data.name).toBe('Thống kê')
    })

    it('[AC16] refuses to delete a group that still has a permission, then deletes it once empty', async () => {
      const group = await newGroup('Báo cáo')
      const perm = await newPermission('REPORT:VIEW', group._id)
      const remove = () =>
        request(app)
          .delete(`/api/v1/permission-group/${group.id}`)
          .set(as(['PERMISSION_GROUP:DELETE']))

      expect((await remove()).status).toBe(409)
      await perm.deleteOne()
      expect((await remove()).status).toBe(200)
      expect(await PermissionGroup.countDocuments({ name: 'Báo cáo' })).toBe(0)
    })

    it('[AC25] answers 404 for an unknown group, 401 without a token and 403 without the permission', async () => {
      const update = (headers: Record<string, string>) =>
        request(app).put(`/api/v1/permission-group/${MISSING_ID}`).set(headers).send({ name: 'Khác nhóm' })

      expect((await update(as(['PERMISSION_GROUP:UPDATE']))).status).toBe(404)
      expect((await update({})).status).toBe(401)
      expect((await update(as([]))).status).toBe(403)
      expect((await request(app).get('/api/v1/permission-group').set(as([]))).status).toBe(403)
    })
  })

  describe('permission', () => {
    it('[AC12, AC25] lists each permission with its group and hides the database fields', async () => {
      const group = await newGroup('Quản lý tài khoản')
      const perm = await newPermission('ACCOUNT:LIST', group._id)

      const res = await request(app)
        .get('/api/v1/permission')
        .set(as(['PERMISSION:LIST']))

      expect(res.status).toBe(200)
      expect(res.body.data).toEqual([
        {
          id: perm.id,
          code: 'ACCOUNT:LIST',
          name: 'Name of ACCOUNT:LIST',
          description: '',
          inUse: true,
          groupCount: 0,
          group: { id: group.id, name: 'Quản lý tài khoản' }
        }
      ])
      HIDDEN_KEYS.forEach((key) => expect(res.body.data[0]).not.toHaveProperty(key))
    })

    it('[AC25] needs a login and PERMISSION:LIST', async () => {
      expect((await request(app).get('/api/v1/permission')).status).toBe(401)
      expect((await request(app).get('/api/v1/permission').set(as([]))).status).toBe(403)
    })

    it('[AC17] creates a permission with an upper case code and refuses a bad or duplicate code', async () => {
      const group = await newGroup('Báo cáo')
      const send = (code: string, name = 'Xem báo cáo') =>
        request(app)
          .post('/api/v1/permission')
          .set(as(['PERMISSION:CREATE']))
          .send({ code, name, permissionGroupId: group.id })

      const created = await send('REPORT:VIEW')
      expect(created.status).toBe(201)
      expect(created.body.data).toEqual({
        id: expect.any(String),
        code: 'REPORT:VIEW',
        name: 'Xem báo cáo',
        description: '',
        inUse: false,
        groupCount: 0,
        group: { id: group.id, name: 'Báo cáo' }
      })
      expect((await send('REPORT:VIEW', 'Tên khác')).status).toBe(409)
      expect((await send('report:view', 'Tên khác 2')).status).toBe(422)
      expect((await send('REPORT', 'Tên khác 3')).status).toBe(422)
    })

    it('[AC17] answers 404 when the permission group does not exist', async () => {
      const res = await request(app)
        .post('/api/v1/permission')
        .set(as(['PERMISSION:CREATE']))
        .send({ code: 'REPORT:VIEW', name: 'Xem báo cáo', permissionGroupId: MISSING_ID })

      expect(res.status).toBe(404)
    })

    it('[AC17] changes the code, the name, the description and the group of a permission no route checks', async () => {
      const from = await newGroup('Báo cáo')
      const to = await newGroup('Thống kê')
      const perm = await newPermission('REPORT:VIEW', from._id)

      const res = await request(app)
        .put(`/api/v1/permission/${perm.id}`)
        .set(as(['PERMISSION:UPDATE']))
        .send({ name: 'Đọc báo cáo', description: 'Mô tả', permissionGroupId: to.id, code: 'REPORT:READ' })

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({
        code: 'REPORT:READ',
        name: 'Đọc báo cáo',
        description: 'Mô tả',
        group: { id: to.id }
      })
    })

    it('[AC13, AC15] keeps the code of a permission that a route checks and lets its other fields change', async () => {
      const group = await newGroup('Nội dung')
      const perm = await newPermission('TOPIC:LIST', group._id)
      const update = (body: object) =>
        request(app)
          .put(`/api/v1/permission/${perm.id}`)
          .set(as(['PERMISSION:UPDATE'], true))
          .send(body)

      expect((await update({ code: 'TOPIC:READ' })).status).toBe(409)
      const renamed = await update({ code: 'TOPIC:LIST', name: 'Xem chủ đề' })
      expect(renamed.status).toBe(200)
      expect(renamed.body.data).toMatchObject({ code: 'TOPIC:LIST', name: 'Xem chủ đề', inUse: true })

      const remove = await request(app)
        .delete(`/api/v1/permission/${perm.id}`)
        .set(as(['PERMISSION:DELETE'], true))
      expect(remove.status).toBe(409)
      expect(await Permission.countDocuments({ code: 'TOPIC:LIST' })).toBe(1)
    })

    it('[AC15] only a super admin moves a permission to a code that a route checks, and its groups keep it', async () => {
      const group = await newGroup('Nội dung')
      const perm = await newPermission('TOPIC:OLD', group._id)
      const editor = await Group.create({ name: 'Editor', permissionIds: [perm._id] })
      const update = (isSuperAdmin: boolean) =>
        request(app)
          .put(`/api/v1/permission/${perm.id}`)
          .set(as(['PERMISSION:UPDATE'], isSuperAdmin))
          .send({ code: 'TOPIC:DELETE' })

      expect((await update(false)).status).toBe(403)
      const moved = await update(true)
      expect(moved.status).toBe(200)
      expect(moved.body.data).toMatchObject({ code: 'TOPIC:DELETE', inUse: true, groupCount: 1 })
      expect((await Group.findById(editor.id))?.permissionIds.map(String)).toEqual([perm.id])
    })

    it('[AC17] refuses to change a code to one that exists', async () => {
      const group = await newGroup('Báo cáo')
      await newPermission('REPORT:VIEW', group._id)
      const perm = await newPermission('REPORT:EXPORT', group._id)

      const res = await request(app)
        .put(`/api/v1/permission/${perm.id}`)
        .set(as(['PERMISSION:UPDATE']))
        .send({ code: 'REPORT:VIEW' })
      expect(res.status).toBe(409)
    })

    it('[AC18] deletes a permission, removes it from every group and says how many held it', async () => {
      const group = await newGroup('Báo cáo')
      const perm = await newPermission('REPORT:VIEW', group._id)
      const other = await newPermission('REPORT:EXPORT', group._id)
      await Group.create({ name: 'Editor', permissionIds: [perm._id, other._id] })
      await Group.create({ name: 'Viewer', permissionIds: [perm._id] })
      await Group.create({ name: 'Nobody', permissionIds: [] })

      const res = await request(app)
        .delete(`/api/v1/permission/${perm.id}`)
        .set(as(['PERMISSION:DELETE']))

      expect(res.status).toBe(200)
      expect(res.body.data).toEqual({ removedFromGroups: 2 })
      expect(await Permission.countDocuments({ code: 'REPORT:VIEW' })).toBe(0)
      expect((await Group.findOne({ name: 'Editor' }))?.permissionIds.map(String)).toEqual([other.id])
      expect((await Group.findOne({ name: 'Viewer' }))?.permissionIds).toEqual([])
    })

    it('[AC25] answers 401 without a token and 403 without the permission', async () => {
      const body = { code: 'REPORT:VIEW', name: 'Xem báo cáo', permissionGroupId: MISSING_ID }

      expect((await request(app).post('/api/v1/permission').send(body)).status).toBe(401)
      expect((await request(app).post('/api/v1/permission').set(as([])).send(body)).status).toBe(403)
      expect((await request(app).delete(`/api/v1/permission/${MISSING_ID}`).set(as([]))).status).toBe(403)
    })
  })

  it('[AC19] gives a new permission to Admin and to no other group', async () => {
    const group = await newGroup('Báo cáo')
    const admin = await Group.create({ name: GROUP_NAME.ADMIN, permissionIds: [] })
    const editor = await Group.create({ name: 'Editor', permissionIds: [] })

    const res = await request(app)
      .post('/api/v1/permission')
      .set(as(['PERMISSION:CREATE']))
      .send({ code: 'REPORT:VIEW', name: 'Xem báo cáo', permissionGroupId: group.id })

    expect(res.status).toBe(201)
    expect((await Group.findById(admin.id))?.permissionIds.map(String)).toEqual([res.body.data.id])
    expect((await Group.findById(editor.id))?.permissionIds).toEqual([])
  })

  it('[AC14] lists every permission of a group, however many there are', async () => {
    const group = await newGroup('Báo cáo')
    await Permission.insertMany(
      Array.from({ length: 600 }, (_, row) => ({
        code: `BULK:P${row}`,
        name: `Permission ${row}`,
        permissionGroupId: group._id
      }))
    )

    const list = await request(app)
      .get('/api/v1/permission-group')
      .set(as(['PERMISSION_GROUP:LIST']))

    expect(list.body.data[0].permissions).toHaveLength(600)
  })

  it('[AC19] an admin that lacks a permission cannot put it in a group, one that holds it can', async () => {
    const group = await newGroup('Báo cáo')
    const perm = await newPermission('REPORT:VIEW', group._id)
    const custom = await Group.create({ name: 'Editor', permissionIds: [] })
    const grant = (headers: Record<string, string>) =>
      request(app)
        .put(`/api/v1/group/${custom.id}`)
        .set(headers)
        .send({ permissionIds: [perm.id] })

    expect((await grant(as(['GROUP:UPDATE']))).status).toBe(403)
    expect((await grant(as(['GROUP:UPDATE', 'REPORT:VIEW']))).status).toBe(200)
  })
})
