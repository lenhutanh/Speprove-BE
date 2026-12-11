import mongoose, { ConnectOptions } from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'

let replSet: MongoMemoryReplSet | undefined

export async function startMongo(options: ConnectOptions = {}) {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  mongoose.set('transactionAsyncLocalStorage', true)
  await mongoose.connect(replSet.getUri(), { dbName: 'speprove_test', ...options })
}

export async function stopMongo() {
  await mongoose.disconnect()
  await replSet?.stop()
}

export async function resetMongo() {
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
  const collections = await mongoose.connection.db!.collections()
  await Promise.all(collections.map((collection) => collection.deleteMany({})))
}
