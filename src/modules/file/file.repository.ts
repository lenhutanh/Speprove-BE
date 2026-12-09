import { BaseRepository } from '~/core/persistence/base.repository'
import { CreateInput, Entity } from '~/core/persistence/entity.util'
import { AudioFileType, File, FileType } from './file.model'
import { IFileRepository } from './file.repository.interface'
import { FILE_KIND } from './file.constants'

export class FileRepository extends BaseRepository<FileType> implements IFileRepository {
  constructor() {
    super(File)
  }

  public async createAudio(data: CreateInput<AudioFileType>): Promise<Entity<AudioFileType>> {
    const audio = await this.create({ ...data, kind: FILE_KIND.AUDIO } as FileType)
    return audio as Entity<AudioFileType>
  }
}
