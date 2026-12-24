import request from 'supertest'
import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { env } from '~/config/env.config'
import { createApp } from '~/main/app'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { AccountService } from '~/modules/account/public'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { PermissionGroup } from '~/modules/account/permission-group/permission-group.model'
import { Permission } from '~/modules/account/permission/permission.model'
import { InMemoryStorageProvider } from '~/modules/file/adapters/storage/in-memory-storage.provider'
import { FILE_PURPOSE, FILE_STATUS, FILE_TOKENS } from '~/modules/file/file.constants'
import { File } from '~/modules/file/file.model'
import { FileService } from '~/modules/file/public'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor, accessTokenForUser } from '../../support/tokens'

const ACCOUNT_COUNT = 15
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89
])

describe('Account & Admin API', () => {
  let app: ReturnType<typeof createApp>
  let defaultGroupId: string
  let otherGroupId: string

  beforeAll(async () => {
    setupTestContainer()
    app = createApp()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    const group = await Group.create({ name: 'learner', permissionIds: [] })
    const otherGroup = await Group.create({ name: 'moderator', permissionIds: [] })
    defaultGroupId = group._id.toString()
    otherGroupId = otherGroup._id.toString()
  })

  it('[AC1] GET /api/v1/account searches by email and name and filters by status and group', async () => {
    const make = (fullName: string, email: string, groupId: string, status: string) =>
      Account.create({ fullName, email, groupId, status })
    await make('Nguyen An', 'an@example.com', defaultGroupId, ACCOUNT_STATUS.ACTIVE)
    await make('Tran Binh', 'binh@example.com', defaultGroupId, ACCOUNT_STATUS.LOCKED)
    await make('Le Cuong', 'cuong@example.com', otherGroupId, ACCOUNT_STATUS.ACTIVE)
    const list = async (query: string) => {
      const res = await request(app)
        .get(`/api/v1/account?${query}`)
        .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:LIST'])}` })
      expect(res.status).toBe(200)
      return res.body.data.map((account: { email: string }) => account.email).sort()
    }

    expect(await list('search=binh')).toEqual(['binh@example.com'])
    expect(await list('search=Nguyen')).toEqual(['an@example.com'])
    expect(await list('status=LOCKED')).toEqual(['binh@example.com'])
    expect(await list(`groupId=${otherGroupId}`)).toEqual(['cuong@example.com'])
    expect(await list(`status=ACTIVE&groupId=${defaultGroupId}`)).toEqual(['an@example.com'])
  })

  it('[AC1] GET /api/v1/account answers one page and hides the password and the database fields', async () => {
    await Account.create(
      Array.from({ length: ACCOUNT_COUNT }, (_, row) => ({
        fullName: `Learner ${row}`,
        email: `learner${row}@example.com`,
        groupId: defaultGroupId,
        status: ACCOUNT_STATUS.ACTIVE
      }))
    )

    const res = await request(app)
      .get('/api/v1/account')
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:LIST'])}` })

    expect(res.status).toBe(200)
    expect(res.body.data.length).toBeLessThan(ACCOUNT_COUNT)
    expect(res.body.meta.total).toBe(ACCOUNT_COUNT)
    for (const key of ['password', '_id', '__v', 'deletedAt']) expect(res.body.data[0]).not.toHaveProperty(key)
    expect(res.body.data[0].fullName).toBeDefined()
  })

  it('[AC1] GET /api/v1/account answers the avatar and the permission codes of the group', async () => {
    const permissionGroup = await PermissionGroup.create({ name: 'Users' })
    const permission = await Permission.create({
      name: 'List accounts',
      code: 'ACCOUNT:LIST',
      permissionGroupId: permissionGroup._id
    })
    const group = await Group.create({ name: 'Support', permissionIds: [permission._id] })
    const avatar = await File.create({
      ownerId: new Types.ObjectId(),
      purpose: FILE_PURPOSE.AVATAR,
      status: FILE_STATUS.READY,
      storageKey: 'avatar/an.png',
      originalName: 'an.png',
      visibility: 'PUBLIC',
      mimeType: 'image/png',
      sizeBytes: 1
    })
    await Account.create({ fullName: 'An', email: 'an@example.com', groupId: group._id, avatarId: avatar._id })

    const res = await request(app)
      .get('/api/v1/account')
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:LIST'])}` })

    expect(res.body.data[0].avatarUrl).toMatch(/avatar\/an\.png$/)
    expect(res.body.data[0].group.permissions).toEqual(['ACCOUNT:LIST'])
  })

  it('[AC25] a super admin passes every permission check', async () => {
    const res = await request(app)
      .get('/api/v1/account')
      .set({ Authorization: `Bearer ${accessTokenFor([], true)}` })

    expect(res.status).toBe(200)
  })

  it('[AC25] GET /api/v1/account answers 403 without ACCOUNT:LIST', async () => {
    const res = await request(app)
      .get('/api/v1/account')
      .set({ Authorization: `Bearer ${accessTokenFor([])}` })

    expect(res.status).toBe(403)
  })

  it('[AC1] GET /api/v1/account/:id returns mapped account and 404 when missing', async () => {
    const acc = await Account.create({
      fullName: 'Target Learner',
      email: 'target@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })

    const ok = await request(app)
      .get(`/api/v1/account/${acc._id}`)
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:VIEW'])}` })

    expect(ok.status).toBe(200)
    expect(ok.body.data).toMatchObject({
      id: acc._id.toString(),
      email: 'target@example.com',
      fullName: 'Target Learner'
    })
    expect(ok.body.data).not.toHaveProperty('password')

    const missing = await request(app)
      .get(`/api/v1/account/${new Types.ObjectId()}`)
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:VIEW'])}` })
    expect(missing.status).toBe(404)
  })

  it('[AC4] PATCH /api/v1/account/:id/status locks/unlocks and guards self & superAdmin', async () => {
    const adminId = new Types.ObjectId().toString()
    const user = await Account.create({
      fullName: 'User One',
      email: 'u1@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })
    const superAdmin = await Account.create({
      fullName: 'Super Admin',
      email: 'sa@example.com',
      groupId: defaultGroupId,
      isSuperAdmin: true,
      status: ACCOUNT_STATUS.ACTIVE
    })

    const lockRes = await request(app)
      .patch(`/api/v1/account/${user._id}/status`)
      .set({ Authorization: `Bearer ${accessTokenForUser(adminId, ['ACCOUNT:UPDATE_STATUS'])}` })
      .send({ status: ACCOUNT_STATUS.LOCKED })
    expect(lockRes.status).toBe(200)
    expect(lockRes.body.data.status).toBe(ACCOUNT_STATUS.LOCKED)

    const invalidStatus = await request(app)
      .patch(`/api/v1/account/${user._id}/status`)
      .set({ Authorization: `Bearer ${accessTokenForUser(adminId, ['ACCOUNT:UPDATE_STATUS'])}` })
      .send({ status: 'pending' })
    expect(invalidStatus.status).toBe(422)

    const selfRes = await request(app)
      .patch(`/api/v1/account/${adminId}/status`)
      .set({ Authorization: `Bearer ${accessTokenForUser(adminId, ['ACCOUNT:UPDATE_STATUS'])}` })
      .send({ status: ACCOUNT_STATUS.LOCKED })
    expect(selfRes.status).toBe(400)

    const saRes = await request(app)
      .patch(`/api/v1/account/${superAdmin._id}/status`)
      .set({ Authorization: `Bearer ${accessTokenForUser(adminId, ['ACCOUNT:UPDATE_STATUS'])}` })
      .send({ status: ACCOUNT_STATUS.LOCKED })
    expect(saRes.status).toBe(403)
  })

  it('[AC2] PATCH /api/v1/account/:id/group assigns group, checks existence, and guards superAdmin', async () => {
    const user = await Account.create({
      fullName: 'User Two',
      email: 'u2@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })
    const superAdmin = await Account.create({
      fullName: 'Super Admin',
      email: 'sa2@example.com',
      groupId: defaultGroupId,
      isSuperAdmin: true,
      status: ACCOUNT_STATUS.ACTIVE
    })

    const ok = await request(app)
      .patch(`/api/v1/account/${user._id}/group`)
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:ASSIGN_GROUP'])}` })
      .send({ groupId: otherGroupId })
    expect(ok.status).toBe(200)
    expect(ok.body.data.group.id).toBe(otherGroupId)

    const missingGroup = await request(app)
      .patch(`/api/v1/account/${user._id}/group`)
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:ASSIGN_GROUP'])}` })
      .send({ groupId: new Types.ObjectId().toString() })
    expect(missingGroup.status).toBe(404)

    const saRes = await request(app)
      .patch(`/api/v1/account/${superAdmin._id}/group`)
      .set({ Authorization: `Bearer ${accessTokenFor(['ACCOUNT:ASSIGN_GROUP'])}` })
      .send({ groupId: otherGroupId })
    expect(saRes.status).toBe(403)
  })

  it('[AC2] PATCH /api/v1/account/:id/group refuses the own account and changes nothing', async () => {
    const admin = await Account.create({
      fullName: 'Group Admin',
      email: 'group-admin@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })

    const res = await request(app)
      .patch(`/api/v1/account/${admin._id}/group`)
      .set({ Authorization: `Bearer ${accessTokenForUser(admin.id, ['ACCOUNT:ASSIGN_GROUP'])}` })
      .send({ groupId: otherGroupId })

    expect(res.status).toBe(400)
    expect((await Account.findById(admin._id))?.groupId.toString()).toBe(defaultGroupId)
  })

  describe('[AC11] an admin manages only what is below it', () => {
    const MANAGE = ['ACCOUNT:UPDATE_STATUS', 'ACCOUNT:ASSIGN_GROUP', 'ACCOUNT:DELETE']

    const setup = async () => {
      const permissionGroup = await PermissionGroup.create({ name: 'Accounts' })
      const heldPermission = await Permission.create({
        name: 'List',
        code: 'ACCOUNT:LIST',
        permissionGroupId: permissionGroup._id
      })
      const lackedPermission = await Permission.create({
        name: 'Remove',
        code: 'GROUP:DELETE',
        permissionGroupId: permissionGroup._id
      })
      const adminGroup = await Group.create({
        name: GROUP_NAME.ADMIN,
        permissionIds: [heldPermission._id, lackedPermission._id]
      })
      const lowerGroup = await Group.create({ name: 'Support', permissionIds: [heldPermission._id] })
      const newAccount = (email: string, groupId: string) =>
        Account.create({ fullName: email, email, groupId, status: ACCOUNT_STATUS.ACTIVE })
      return {
        adminGroup,
        lowerGroup,
        learner: await newAccount('learner@example.com', defaultGroupId),
        otherAdmin: await newAccount('other-admin@example.com', adminGroup.id)
      }
    }

    const as = (permissions: string[], isSuperAdmin = false) => ({
      Authorization: `Bearer ${accessTokenFor(permissions, isSuperAdmin)}`
    })

    it('refuses to lock, move or delete a member of Admin, and nothing changes', async () => {
      const { otherAdmin, lowerGroup } = await setup()

      const lock = await request(app)
        .patch(`/api/v1/account/${otherAdmin.id}/status`)
        .set(as(MANAGE))
        .send({ status: ACCOUNT_STATUS.LOCKED })
      const move = await request(app)
        .patch(`/api/v1/account/${otherAdmin.id}/group`)
        .set(as(MANAGE))
        .send({ groupId: lowerGroup.id })
      const remove = await request(app).delete(`/api/v1/account/${otherAdmin.id}`).set(as(MANAGE))

      expect([lock.status, move.status, remove.status]).toEqual([403, 403, 403])
      const after = await Account.findById(otherAdmin.id)
      expect(after?.status).toBe(ACCOUNT_STATUS.ACTIVE)
      expect(after?.groupId.toString()).toBe(String(otherAdmin.groupId))
      expect(after?.deletedAt).toBeNull()
    })

    it('refuses to move anyone into Admin, or into a group that holds a permission it lacks', async () => {
      const { learner, adminGroup, lowerGroup } = await setup()
      const actor = [...MANAGE, 'ACCOUNT:LIST']
      const move = (groupId: string) =>
        request(app).patch(`/api/v1/account/${learner.id}/group`).set(as(actor)).send({ groupId })

      expect((await move(adminGroup.id)).status).toBe(403)
      expect((await Account.findById(learner.id))?.groupId.toString()).toBe(defaultGroupId)

      const ok = await move(lowerGroup.id)
      expect(ok.status).toBe(200)
      expect(ok.body.data.group.id).toBe(lowerGroup.id)
    })

    it('lets a super admin manage a member of Admin and move anyone into it', async () => {
      const { otherAdmin, learner, adminGroup } = await setup()

      const lock = await request(app)
        .patch(`/api/v1/account/${otherAdmin.id}/status`)
        .set(as([], true))
        .send({ status: ACCOUNT_STATUS.LOCKED })
      const promote = await request(app)
        .patch(`/api/v1/account/${learner.id}/group`)
        .set(as([], true))
        .send({ groupId: adminGroup.id })

      expect([lock.status, promote.status]).toEqual([200, 200])
    })
  })

  it('[AC3] DELETE /api/v1/account/:id soft-deletes and guards self & superAdmin', async () => {
    const adminId = new Types.ObjectId().toString()
    const user = await Account.create({
      fullName: 'User Three',
      email: 'u3@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })
    const superAdmin = await Account.create({
      fullName: 'Super Admin',
      email: 'sa3@example.com',
      groupId: defaultGroupId,
      isSuperAdmin: true,
      status: ACCOUNT_STATUS.ACTIVE
    })

    const selfRes = await request(app)
      .delete(`/api/v1/account/${adminId}`)
      .set({ Authorization: `Bearer ${accessTokenForUser(adminId, ['ACCOUNT:DELETE'])}` })
    expect(selfRes.status).toBe(400)

    const saRes = await request(app)
      .delete(`/api/v1/account/${superAdmin._id}`)
      .set({ Authorization: `Bearer ${accessTokenForUser(adminId, ['ACCOUNT:DELETE'])}` })
    expect(saRes.status).toBe(403)

    const ok = await request(app)
      .delete(`/api/v1/account/${user._id}`)
      .set({ Authorization: `Bearer ${accessTokenForUser(adminId, ['ACCOUNT:DELETE'])}` })
    expect(ok.status).toBe(200)
    const deleted = await Account.findById(user._id)
    expect(deleted?.deletedAt).not.toBeNull()
  })

  it('PUT /api/v1/account/update-profile sets, replaces and removes the avatar, and keeps it on a name change', async () => {
    const user = await Account.create({
      fullName: 'Avatar Owner',
      email: 'avatar@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })
    const userId = user._id.toString()
    const auth = { Authorization: `Bearer ${accessTokenForUser(userId)}` }
    const storage = container.resolve<InMemoryStorageProvider>(FILE_TOKENS.IStorageProvider)
    const fileService = container.resolve(FileService)

    const uploadAvatar = async (): Promise<string> => {
      const init = await fileService.initUpload(userId, {
        fileName: 'avatar.png',
        contentType: 'image/png',
        sizeBytes: PNG_BYTES.length,
        purpose: FILE_PURPOSE.AVATAR
      })
      storage.seedObject(env.STORAGE.BUCKETS.QUARANTINE, `${init.fileId}.png`, PNG_BYTES, 'image/png')
      await fileService.completeUpload(userId, init.fileId)
      return init.fileId
    }

    const firstAvatarId = await uploadAvatar()
    const first = await request(app).put('/api/v1/account/update-profile').set(auth).send({ avatarId: firstAvatarId })
    expect(first.status).toBe(200)
    expect(first.body.data.avatarUrl).toBe(`${env.STORAGE.PUBLIC_BASE_URL}/${firstAvatarId}.png`)

    const secondAvatarId = await uploadAvatar()
    await request(app).put('/api/v1/account/update-profile').set(auth).send({ avatarId: secondAvatarId })

    const me = await request(app).get('/api/v1/account/me').set(auth)
    expect(me.body.data.avatarUrl).toBe(`${env.STORAGE.PUBLIC_BASE_URL}/${secondAvatarId}.png`)
    expect((await File.findById(firstAvatarId).lean())?.status).toBe(FILE_STATUS.DELETED)

    const renamed = await request(app).put('/api/v1/account/update-profile').set(auth).send({ fullName: 'New Name' })
    expect(renamed.body.data.avatarUrl).toBe(`${env.STORAGE.PUBLIC_BASE_URL}/${secondAvatarId}.png`)

    const removed = await request(app).put('/api/v1/account/update-profile').set(auth).send({ avatarId: null })
    expect(removed.body.data.avatarUrl).toBe('')
    expect((await File.findById(secondAvatarId).lean())?.status).toBe(FILE_STATUS.DELETED)
  })

  it('[AC1][AC2][AC3][AC4][AC5] GET /me and PUT /update-profile save, preserve, clear and validate phone, targetBand and examDate', async () => {
    const user = await Account.create({
      fullName: 'Profile Learner',
      email: 'profile@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })
    const auth = { Authorization: `Bearer ${accessTokenForUser(user.id)}` }

    const initial = await request(app).get('/api/v1/account/me').set(auth)
    expect(initial.status).toBe(200)
    expect(initial.body.data).toMatchObject({ phone: null, targetBand: null, examDate: null })

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
    const saved = await request(app)
      .put('/api/v1/account/update-profile')
      .set(auth)
      .send({ phone: ' +84 912 345 678 ', targetBand: 7.5, examDate: today })
    expect(saved.status).toBe(200)
    expect(saved.body.data).toMatchObject({ phone: '+84912345678', targetBand: 7.5, examDate: today })

    const kept = await request(app).put('/api/v1/account/update-profile').set(auth).send({ fullName: 'Updated Name' })
    expect(kept.status).toBe(200)
    expect(kept.body.data).toMatchObject({
      fullName: 'Updated Name',
      phone: '+84912345678',
      targetBand: 7.5,
      examDate: today
    })

    const cleared = await request(app)
      .put('/api/v1/account/update-profile')
      .set(auth)
      .send({ phone: null, targetBand: null, examDate: null })
    expect(cleared.status).toBe(200)
    expect(cleared.body.data).toMatchObject({ phone: null, targetBand: null, examDate: null })

    for (const invalid of [
      { phone: '1234567' },
      { phone: '1234567890123456' },
      { phone: '+84-912-345-678' },
      { phone: '' },
      { targetBand: 3.5 },
      { targetBand: 9.5 },
      { targetBand: 6.2 },
      { examDate: '2020-01-01' },
      { examDate: '2028-02-30' },
      { examDate: 'not-a-date' }
    ]) {
      const res = await request(app).put('/api/v1/account/update-profile').set(auth).send(invalid)
      expect(res.status).toBe(422)
    }
  })

  it('[learner-redesign AC23] saves, keeps and clears the introduction of a learner', async () => {
    const user = await Account.create({
      fullName: 'An',
      email: 'an@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE
    })
    const save = (body: object) =>
      request(app)
        .put('/api/v1/account/update-profile')
        .set({ Authorization: `Bearer ${accessTokenForUser(user.id)}` })
        .send(body)
    const introduction = {
      bio: 'I like telling travel stories',
      occupation: 'STUDENT',
      interests: ['TRAVEL', 'MOVIES']
    }

    expect((await save({ fullName: 'An' })).body.data).toMatchObject({ bio: null, occupation: null, interests: [] })
    expect((await save(introduction)).body.data).toMatchObject(introduction)
    expect((await save({ fullName: 'An Le' })).body.data).toMatchObject(introduction)
    expect((await save({ bio: '', occupation: null, interests: [] })).body.data).toMatchObject({
      bio: null,
      occupation: null,
      interests: []
    })

    for (const invalid of [
      { bio: 'a'.repeat(201) },
      { occupation: 'ASTRONAUT' },
      { interests: ['TRAVEL', 'MOVIES', 'MUSIC', 'SPORTS'] },
      { interests: ['TRAVEL', 'TRAVEL'] },
      { interests: ['POLITICS'] }
    ]) {
      expect((await save(invalid)).status).toBe(422)
    }
  })

  it('[learning-path AC2, AC4] updateGoal saves the target and the exam date, and marks the survey as answered once', async () => {
    const user = await Account.create({
      fullName: 'Goal Learner',
      email: 'goal@example.com',
      groupId: defaultGroupId,
      status: ACCOUNT_STATUS.ACTIVE,
      balance: 100
    })
    const service = container.resolve(AccountService)
    const getMe = async () => (await service.getMe(user.id)).onboardedAt
    expect(await getMe()).toBeNull()

    const goal = await service.updateGoal(user.id, { targetBand: 7, examDate: new Date('2027-09-12T00:00:00.000Z') })
    expect(goal).toEqual({ targetBand: 7, examDate: '2027-09-12', balance: 100 })
    expect(await service.getGoal(user.id)).toEqual(goal)
    const onboardedAt = await getMe()
    expect(onboardedAt).not.toBeNull()

    await service.updateGoal(user.id, { targetBand: 7.5, examDate: null })
    expect(await getMe()).toBe(onboardedAt)
    await expect(service.getGoal('64b0000000000000000000ff')).rejects.toMatchObject({ statusCode: 404 })
  })
})
