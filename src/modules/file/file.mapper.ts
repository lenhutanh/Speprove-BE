import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { FileType, AudioFileType, ImageFileType } from './file.model'
import { FileResponseDto } from './file.dto'
import { FILE_KIND } from './file.constants'

@singleton()
export class FileMapper extends BaseMapper<Entity<FileType>, FileResponseDto> {
  toResponse(entity: Entity<FileType>): FileResponseDto {
    const response: FileResponseDto = {
      id: entity.id,
      url: entity.url,
      fileName: entity.fileName,
      fileSize: entity.fileSize ?? undefined,
      mimeType: entity.mimeType,
      kind: entity.kind,
      createdAt: entity.createdAt
    }

    switch (entity.kind) {
      case FILE_KIND.AUDIO: {
        const audioEntity = entity as Entity<AudioFileType>
        response.duration = audioEntity.duration ?? undefined
        response.transcript = audioEntity.transcript ?? undefined
        break
      }

      case FILE_KIND.IMAGE: {
        const imageEntity = entity as Entity<ImageFileType>
        response.width = imageEntity.width ?? undefined
        response.height = imageEntity.height ?? undefined
        break
      }
    }

    return response
  }
}
