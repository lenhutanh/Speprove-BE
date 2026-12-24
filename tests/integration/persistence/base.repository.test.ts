import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { IGroupRepository } from '~/modules/account/group/group.repository.interface'
import { Permission } from '~/modules/account/permission/permission.model'
import { MOCK_TEST_STATUS, MOCK_TEST_TYPE } from '~/modules/practice/mock-test/mock-test.constants'
import { IMockTestRepository } from '~/modules/practice/mock-test/mock-test.repository.interface'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { GROUP_TOKENS } from '~/modules/account/group/group.constants'
import { MOCK_TEST_TOKENS } from '~/modules/practice/mock-test/mock-test.constants'

describe('base repository', () => {
  let groups: IGroupRepository
  let sessions: IMockTestRepository

  beforeAll(async () => {
    setupTestContainer()
    groups = container.resolve<IGroupRepository>(GROUP_TOKENS.IGroupRepository)
    sessions = container.resolve<IMockTestRepository>(MOCK_TEST_TOKENS.IMockTestRepository)
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('create, findById and updateById return the same shape, with a string id and no _id', async () => {
    const created = await groups.create({ name: 'learner', permissionIds: [] })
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
      code: 'ACCOUNT:VIEW',
      permissionGroupId: new Types.ObjectId()
    })
    const created = await groups.create(
      { name: 'learner', permissionIds: [permission._id.toString()] },
      { populate: 'permissionIds' }
    )
    const found = await groups.findById(created.id, { populate: 'permissionIds' })

    for (const group of [created, found!]) {
      expect(group.permissionIds).toEqual([
        expect.objectContaining({ id: permission._id.toString(), code: 'ACCOUNT:VIEW' })
      ])
      expect(group.permissionIds[0]).not.toHaveProperty('_id')
    }
  })

  it('returns every reference as a string, at the top level, in an array and in a sub-document', async () => {
    const [userId, forecastId, voiceId, topicId, questionId] = Array.from({ length: 5 }, () => new Types.ObjectId())
    const created = await sessions.create({
      userId,
      forecastId,
      voiceId,
      type: MOCK_TEST_TYPE.MOCK_PART_1,
      items: [
        {
          order: 0,
          part: 1,
          questionId,
          question: { content: 'Do you like music?', part: 1, topicId, bulletPoints: [] }
        }
      ] as never
    })
    const found = await sessions.findById(created.id)
    const [listed] = await sessions.findMany({ userId }, { limit: 1 })
    const updated = await sessions.updateById(created.id, { $set: { status: MOCK_TEST_STATUS.IN_PROGRESS } })

    for (const session of [created, found!, listed, updated!]) {
      expect({ userId: session.userId, voiceId: session.voiceId, items: session.items }).toEqual({
        userId: userId.toString(),
        voiceId: voiceId.toString(),
        items: [
          {
            order: 0,
            part: 1,
            questionId: questionId.toString(),
            question: {
              content: 'Do you like music?',
              part: 1,
              topicId: topicId.toString(),
              topicName: null,
              category: null,
              bulletPoints: [],
              parentId: null,
              parentContent: null
            },
            note: ''
          }
        ]
      })
      expect(session.createdAt).toBeInstanceOf(Date)
    }
    expect(updated!.status).toBe(MOCK_TEST_STATUS.IN_PROGRESS)
  })

  it('findMany refuses to read more than MAX_READ documents at once', async () => {
    await expect(groups.findMany({}, { limit: MAX_READ + 1 })).rejects.toThrow(`at most ${MAX_READ}`)
  })

  it('updateMany returns matched and modified counts separately', async () => {
    const created = await groups.create({ name: 'learner', permissionIds: [] })
    const first = await groups.updateMany({ _id: created.id }, { description: 'same' })
    const second = await groups.updateMany({ _id: created.id }, { description: 'same' })
    const none = await groups.updateMany({ name: 'does-not-exist' }, { description: 'same' })

    expect(first).toEqual({ matched: 1, modified: 1 })
    expect(second).toEqual({ matched: 1, modified: 1 }) // $inc version always modifies matched rows
    expect(none).toEqual({ matched: 0, modified: 0 })
  })

  it('updateMany and hardDeleteMany refuse an empty filter', async () => {
    await expect(groups.updateMany({}, { description: 'nope' })).rejects.toThrow('non-empty filter')
    await expect(groups.hardDeleteMany({})).rejects.toThrow('non-empty filter')
  })

  it('softDelete sets both deletedAt and deletedBy from request context', async () => {
    const { runWithRequestId, setActorId } = await import('~/core/context/request-context')
    const actorId = new Types.ObjectId().toString()
    const created = await groups.create({ name: 'temp-group', permissionIds: [] })

    const deleted = await runWithRequestId('req-soft-del', async () => {
      setActorId(actorId)
      return groups.softDelete(created.id)
    })

    expect(deleted).toBe(true)
    const raw = await groups.findById(created.id, { includeSoftDeleted: true })
    expect(raw?.deletedAt).toBeInstanceOf(Date)
    expect(raw?.deletedBy).toBe(actorId)
  })
})
