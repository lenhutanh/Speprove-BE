import mongoose from 'mongoose'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { pingDB } from '~/config/mongodb.config'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { ListItem } from './list-item.fixtures'

describe('MongoDB connection', () => {
  describe('pingDB', () => {
    afterAll(stopMongo)

    it('rejects while MongoDB is not connected', async () => {
      await expect(pingDB()).rejects.toThrow('MongoDB is not connected')
    })

    it('resolves once MongoDB is connected', async () => {
      await startMongo()

      await expect(pingDB()).resolves.toBeUndefined()
    })
  })

  describe('database query timeout (maxTimeMS)', () => {
    beforeAll(() => startMongo())
    afterAll(async () => {
      mongoose.set('maxTimeMS', undefined)
      await stopMongo()
    })
    beforeEach(resetMongo)

    it('aborts a slow query with MaxTimeMSExpired (code 50) when maxTimeMS is exceeded', async () => {
      await ListItem.create({ ownerId: new mongoose.Types.ObjectId(), rank: 1, tag: 'a', createdAt: new Date() })

      await expect(
        ListItem.find({
          $where: 'sleep(150) || true'
        })
          .maxTimeMS(20)
          .exec()
      ).rejects.toMatchObject({ code: 50 })
    })
  })
})
