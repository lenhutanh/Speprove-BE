import request from 'supertest'
import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { env } from '~/config/env.config'
import { createApp } from '~/main/app'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { Group } from '~/modules/account/group/group.model'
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

  it('[AC4] GET /api/v1/account answers one page and omits username/kind/password', async () => {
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
    expect(res.body.data[0]).not.toHaveProperty('username')
    expect(res.body.data[0]).not.toHaveProperty('kind')
    expect(res.body.data[0]).not.toHaveProperty('password')
    expect(res.body.data[0].fullName).toBeDefined()
  })

  it('[AC3] isSuperAdmin bypasses permission checks', async () => {
    const res = await request(app)
      .get('/api/v1/account')
      .set({ Authorization: `Bearer ${accessTokenFor([], true)}` })

    expect(res.status).toBe(200)
  })

  it('[AC3] normal user without ACCOUNT:LIST receives 403', async () => {
    const res = await request(app)
      .get('/api/v1/account')
      .set({ Authorization: `Bearer ${accessTokenFor([])}` })

    expect(res.status).toBe(403)
  })

  it('[AC5] GET /api/v1/account/:id returns mapped account and 404 when missing', async () => {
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

  it('[AC5] PATCH /api/v1/account/:id/status locks/unlocks and guards self & superAdmin', async () => {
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

  it('[AC5] PATCH /api/v1/account/:id/group assigns group, checks existence, and guards superAdmin', async () => {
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

  it('[AC5] DELETE /api/v1/account/:id soft-deletes and guards self & superAdmin', async () => {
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

  it('[AC5] PUT /api/v1/account/update-profile sets, replaces and removes the avatar, and keeps it on a name change', async () => {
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
})
