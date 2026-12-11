import { container } from 'tsyringe'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
import { InMemoryStorageProvider } from './adapters/storage/in-memory-storage.provider'
import { S3StorageProvider } from './adapters/storage/s3-storage.provider'
import { FILE_TOKENS } from './file.constants'
import { FileRepository } from './file.repository'

export const registerFileModule = () => {
  container.registerSingleton(TOKENS.IFileRepository, FileRepository)

  if (env.NODE_ENV === 'test') {
    container.registerSingleton(FILE_TOKENS.IStorageProvider, InMemoryStorageProvider)
  } else {
    container.registerSingleton(FILE_TOKENS.IStorageProvider, S3StorageProvider)
  }
}
