import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { CreateInput, Entity } from '~/core/persistence/entity.util'
import type { AudioFileType, FileType } from './file.model'

export interface IFileRepository extends IBaseRepository<FileType> {
  createAudio(data: CreateInput<AudioFileType>): Promise<Entity<AudioFileType>>
}
