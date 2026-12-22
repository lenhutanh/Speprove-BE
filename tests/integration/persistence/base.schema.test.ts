import mongoose, { Types } from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { runWithRequestId, setActorId } from '~/core/context/request-context'
import { createApp } from '~/main/app'
import { Group } from '~/modules/account/group/group.model'
import { IGroupRepository } from '~/modules/account/group/group.repository.interface'
import { Topic } from '~/modules/content/topic/topic.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'
import { GROUP_TOKENS } from '~/modules/account/group/group.constants'

const BASE_PATHS = ['createdAt', 'updatedAt', 'createdBy', 'updatedBy']
const TOKEN_ACCOUNT_ID = '64b000000000000000000001'
const ACTOR_ID = new Types.ObjectId().toString()

const groupNamed = (name: string) => ({ name, permissionIds: [] })
const asActor = <T>(work: () => Promise<T>) =>
  runWithRequestId('request-1', () => {
    setActorId(ACTOR_ID)
    return work()
  })

async function storedAudit(name: string) {
  const group = await Group.findOne({ name }).lean()
  return { createdBy: group?.createdBy?.toString() ?? null, updatedBy: group?.updatedBy?.toString() ?? null }
}

async function storedVersion(name: string) {
  const group = (await Group.findOne({ name }).lean()) as { version?: number; __v?: number } | null
  return { version: group?.version, __v: group?.__v }
}

describe('base schema', () => {
  describe('base model', () => {
    let app: ReturnType<typeof createApp>
    let groups: IGroupRepository

    beforeAll(async () => {
      setupTestContainer()
      app = createApp()
      groups = container.resolve<IGroupRepository>(GROUP_TOKENS.IGroupRepository)
      await startMongo()
    })
    afterAll(stopMongo)
    beforeEach(resetMongo)

    it('gives every model timestamps, createdBy, updatedBy and the version key', () => {
      for (const model of Object.values(mongoose.models)) {
        expect(model.schema.get('versionKey'), model.modelName).toBe('version')
        for (const path of BASE_PATHS) expect(model.schema.path(path), `${model.modelName}.${path}`).toBeDefined()
      }
    })

    it('gives no child schema the base fields', () => {
      for (const model of Object.values(mongoose.models)) {
        for (const child of model.schema.childSchemas) {
          for (const path of [...BASE_PATHS, 'version']) {
            expect(child.schema.path(path), `${model.modelName} > ${child.model.path}.${path}`).toBeUndefined()
          }
        }
      }
    })

    it('records the signed-in account on a write made through the API', async () => {
      const auth = { Authorization: `Bearer ${accessTokenFor(['TOPIC:CREATE', 'TOPIC:UPDATE'])}` }

      const created = await request(app).post('/api/v1/topic').set(auth).send({ name: 'Travel' })
      const id = created.body.data.id
      expect((await Topic.findById(id).lean())?.createdBy?.toString()).toBe(TOKEN_ACCOUNT_ID)

      await Topic.updateOne({ _id: id }, { updatedBy: null })
      await request(app).put(`/api/v1/topic/${id}`).set(auth).send({ name: 'Trips' })
      expect((await Topic.findById(id).lean())?.updatedBy?.toString()).toBe(TOKEN_ACCOUNT_ID)
    })

    it.each([
      ['create', false, () => groups.create(groupNamed('target'))],
      ['updateOne', true, () => groups.updateOne({ name: 'target' }, { description: 'changed' })],
      ['updateMany', true, () => groups.updateMany({ name: 'target' }, { description: 'changed' })],
      [
        'bulkWrite',
        true,
        () => groups.bulkWrite([{ updateOne: { filter: { name: 'target' }, update: { description: 'changed' } } }])
      ],
      [
        'bulkWrite updateMany',
        true,
        () => groups.bulkWrite([{ updateMany: { filter: { name: 'target' }, update: { description: 'changed' } } }])
      ]
    ])('records the actor of the request on %s', async (_write, targetExists, write) => {
      if (targetExists) await Group.create(groupNamed('target'))

      await asActor(write)

      expect((await storedAudit('target')).updatedBy).toBe(ACTOR_ID)
    })

    it('records the actor as creator on an upsert that inserts and on a bulk insert', async () => {
      await asActor(() =>
        groups.updateOne({ name: 'upserted' }, { $set: { description: 'upserted' } }, { upsert: true })
      )
      await asActor(() => groups.bulkWrite([{ insertOne: { document: groupNamed('inserted') } }]))

      expect(await storedAudit('upserted')).toEqual({ createdBy: ACTOR_ID, updatedBy: ACTOR_ID })
      expect(await storedAudit('inserted')).toEqual({ createdBy: ACTOR_ID, updatedBy: ACTOR_ID })
    })

    it('records no actor for a write in a job, which runs with a request id and no account', async () => {
      await asActor(() => groups.create(groupNamed('target')))

      await runWithRequestId('job-1', () => groups.updateOne({ name: 'target' }, { description: 'by a job' }))
      await runWithRequestId('job-2', () => groups.create(groupNamed('from a job')))

      expect(await storedAudit('target')).toEqual({ createdBy: ACTOR_ID, updatedBy: null })
      expect(await storedAudit('from a job')).toEqual({ createdBy: null, updatedBy: null })
    })
  })

  describe('versioning', () => {
    let groups: IGroupRepository

    beforeAll(async () => {
      setupTestContainer()
      groups = container.resolve<IGroupRepository>(GROUP_TOKENS.IGroupRepository)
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
      await groups.updateOne({ name: 'learner' }, { $set: { description: 'updated' } }, { upsert: true })

      expect((await storedVersion('learner')).version).toBe(1)
    })
  })
})
