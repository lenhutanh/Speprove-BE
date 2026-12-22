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

const as = (permissions: string[], isSuperAdmin = false) => ({
  Authorization: `Bearer ${accessTokenFor(permissions, isSuperAdmin)}`
})

const HIDDEN_KEYS = ['_id', '__v', 'deletedAt', 'deletedBy', 'permissionGroupId']

describe('Group API', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    app = createApp()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  const newPermission = async (code: string, groupName = 'Users') => {
    const permissionGroup =
      (await PermissionGroup.findOne({ name: groupName })) ?? (await PermissionGroup.create({ name: groupName }))
    return Permission.create({ name: `Name of ${code}`, code, permissionGroupId: permissionGroup._id })
  }

  const newAccount = (email: string, groupId: string, deletedAt: Date | null = null) =>
    Account.create({ fullName: email, email, groupId, status: ACCOUNT_STATUS.ACTIVE, deletedAt })

  describe('GET /api/v1/group', () => {
    it('[AC7, AC25] answers id, system flag, member count and permissions, and hides the database fields', async () => {
      const list = await newPermission('ACCOUNT:LIST')
      const editor = await Group.create({ name: 'Editor', permissionIds: [list._id] })
      const user = await Group.create({ name: GROUP_NAME.USER, permissionIds: [] })
      await newAccount('a@example.com', editor.id)
      await newAccount('b@example.com', editor.id)
      await newAccount('gone@example.com', editor.id, new Date())

      const res = await request(app)
        .get('/api/v1/group')
        .set(as(['GROUP:LIST']))

      expect(res.status).toBe(200)
      const byName = Object.fromEntries(res.body.data.map((group: { name: string }) => [group.name, group]))
      expect(byName.Editor).toEqual({
        id: editor.id,
        name: 'Editor',
        description: '',
        isSystem: false,
        memberCount: 2,
        permissionIds: [list.id],
        permissions: ['ACCOUNT:LIST']
      })
      expect(byName[GROUP_NAME.USER]).toMatchObject({ id: user.id, isSystem: true, memberCount: 0 })
      HIDDEN_KEYS.forEach((key) => expect(byName.Editor).not.toHaveProperty(key))
    })

    it('[AC25] needs a login and GROUP:LIST', async () => {
      expect((await request(app).get('/api/v1/group')).status).toBe(401)
      expect((await request(app).get('/api/v1/group').set(as([]))).status).toBe(403)
    })

    it('[AC7] GET /api/v1/group/:id answers the same shape with the member count', async () => {
      const group = await Group.create({ name: 'Editor', permissionIds: [] })
      await newAccount('a@example.com', group.id)

      const res = await request(app)
        .get(`/api/v1/group/${group.id}`)
        .set(as(['GROUP:VIEW']))

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ id: group.id, isSystem: false, memberCount: 1 })
      expect(
        (
          await request(app)
            .get(`/api/v1/group/${new Types.ObjectId()}`)
            .set(as(['GROUP:VIEW']))
        ).status
      ).toBe(404)
    })
  })

  describe('create, update and delete', () => {
    it('[AC6, AC7] creates a group from permission ids, refuses a duplicate name and an unknown permission', async () => {
      const perm = await newPermission('ACCOUNT:LIST')

      const unknown = await request(app)
        .post('/api/v1/group')
        .set(as(['GROUP:CREATE']))
        .send({ name: 'Bad Group', permissionIds: [new Types.ObjectId().toString()] })
      expect(unknown.status).toBe(404)

      const created = await request(app)
        .post('/api/v1/group')
        .set(as(['GROUP:CREATE', 'ACCOUNT:LIST']))
        .send({ name: 'Support', permissionIds: [perm.id] })
      expect(created.status).toBe(201)
      expect(created.body.data).toMatchObject({
        name: 'Support',
        isSystem: false,
        memberCount: 0,
        permissionIds: [perm.id],
        permissions: ['ACCOUNT:LIST']
      })

      const duplicate = await request(app)
        .post('/api/v1/group')
        .set(as(['GROUP:CREATE']))
        .send({ name: 'Support' })
      expect(duplicate.status).toBe(409)
    })

    it('[AC6] renames, describes and re-permissions a custom group', async () => {
      const perm = await newPermission('ACCOUNT:LIST')
      const group = await Group.create({ name: 'Support', permissionIds: [] })
      await Group.create({ name: 'Taken', permissionIds: [] })

      const res = await request(app)
        .put(`/api/v1/group/${group.id}`)
        .set(as(['GROUP:UPDATE', 'ACCOUNT:LIST']))
        .send({ name: 'Helpdesk', description: 'Answers learners', permissionIds: [perm.id] })

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({
        name: 'Helpdesk',
        description: 'Answers learners',
        permissions: ['ACCOUNT:LIST']
      })
      const taken = await request(app)
        .put(`/api/v1/group/${group.id}`)
        .set(as(['GROUP:UPDATE']))
        .send({ name: 'Taken' })
      expect(taken.status).toBe(409)
      const missing = await request(app)
        .put(`/api/v1/group/${new Types.ObjectId()}`)
        .set(as(['GROUP:UPDATE']))
        .send({ description: 'x' })
      expect(missing.status).toBe(404)
    })

    it('[AC6, AC9] a system group cannot be renamed; Admin keeps its permissions, User can change them', async () => {
      const perm = await newPermission('ACCOUNT:LIST')
      const admin = await Group.create({ name: GROUP_NAME.ADMIN, permissionIds: [perm._id] })
      const user = await Group.create({ name: GROUP_NAME.USER, permissionIds: [] })
      const put = (id: string, body: object) =>
        request(app)
          .put(`/api/v1/group/${id}`)
          .set(as(['GROUP:UPDATE', 'ACCOUNT:LIST']))
          .send(body)

      expect((await put(admin.id, { name: 'Boss' })).status).toBe(400)
      expect((await Group.findById(admin.id))?.name).toBe(GROUP_NAME.ADMIN)

      expect((await put(admin.id, { permissionIds: [] })).status).toBe(400)
      expect((await Group.findById(admin.id))?.permissionIds).toHaveLength(1)

      const edited = await put(admin.id, { description: 'All staff', permissionIds: [perm.id] })
      expect(edited.status).toBe(200)
      expect(edited.body.data).toMatchObject({
        isSystem: true,
        description: 'All staff',
        permissions: ['ACCOUNT:LIST']
      })

      const change = await put(user.id, { permissionIds: [perm.id] })
      expect(change.status).toBe(200)
      expect(change.body.data.permissions).toEqual(['ACCOUNT:LIST'])
    })

    it('[AC10] an admin adds only permissions it holds, a super admin any', async () => {
      const held = await newPermission('ACCOUNT:LIST')
      const lacking = await newPermission('GROUP:DELETE')
      const group = await Group.create({ name: 'Support', permissionIds: [lacking._id] })
      const actor = ['GROUP:CREATE', 'GROUP:UPDATE', 'ACCOUNT:LIST']

      const create = await request(app)
        .post('/api/v1/group')
        .set(as(actor))
        .send({ name: 'Helpers', permissionIds: [held.id, lacking.id] })
      expect(create.status).toBe(403)
      expect(await Group.countDocuments({ name: 'Helpers' })).toBe(0)

      const add = await request(app)
        .put(`/api/v1/group/${group.id}`)
        .set(as(actor))
        .send({ permissionIds: [lacking.id, held.id] })
      expect(add.status).toBe(200)

      const keep = await request(app)
        .put(`/api/v1/group/${group.id}`)
        .set(as(actor))
        .send({ description: 'Kept', permissionIds: [lacking.id, held.id] })
      expect(keep.status).toBe(200)

      const other = await Group.create({ name: 'Other', permissionIds: [] })
      const refused = await request(app)
        .put(`/api/v1/group/${other.id}`)
        .set(as(actor))
        .send({ permissionIds: [lacking.id] })
      expect(refused.status).toBe(403)
      expect((await Group.findById(other.id))?.permissionIds).toHaveLength(0)

      const superAdmin = await request(app)
        .put(`/api/v1/group/${other.id}`)
        .set(as([], true))
        .send({ permissionIds: [lacking.id] })
      expect(superAdmin.status).toBe(200)
    })

    it('[AC6] deletes a custom group without members, and refuses a system group or one with members', async () => {
      const used = await Group.create({ name: 'Support', permissionIds: [] })
      await newAccount('a@example.com', used.id)
      const system = await Group.create({ name: GROUP_NAME.USER, permissionIds: [] })
      const empty = await Group.create({ name: 'Empty', permissionIds: [] })

      const del = (id: string) =>
        request(app)
          .delete(`/api/v1/group/${id}`)
          .set(as(['GROUP:DELETE']))
      expect((await del(used.id)).status).toBe(409)
      expect((await del(system.id)).status).toBe(400)
      expect((await del(empty.id)).status).toBe(200)
    })

    it('[AC6] frees the name of a deleted group', async () => {
      await Group.init()
      const group = await Group.create({ name: 'Support', permissionIds: [] })
      await request(app)
        .delete(`/api/v1/group/${group.id}`)
        .set(as(['GROUP:DELETE']))

      const again = await request(app)
        .post('/api/v1/group')
        .set(as(['GROUP:CREATE']))
        .send({ name: 'Support' })
      expect(again.status).toBe(201)
    })
  })
})
