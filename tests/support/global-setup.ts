import { MongoBinary } from 'mongodb-memory-server'

// Parallel test files would otherwise race to download and unpack the same mongod binary on a cold cache
export default async function downloadMongoBinary(): Promise<void> {
  await MongoBinary.getPath()
}
