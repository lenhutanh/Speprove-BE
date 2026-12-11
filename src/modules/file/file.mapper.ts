import { singleton } from 'tsyringe'
import { FilePurpose, FileRejectReason, FileStatus, FileVisibility } from './file.constants'
import { ClaimedFileDto, FileResponseDto } from './file.dto'
import type { FileRecord } from './file.repository.interface'

@singleton()
export class FileMapper {
  public toResponse(entity: FileRecord, url?: string): FileResponseDto {
    return {
      fileId: entity.id,
      status: entity.status as FileStatus,
      purpose: entity.purpose as FilePurpose,
      visibility: entity.visibility as FileVisibility,
      fileName: entity.originalName,
      mimeType: entity.mimeType,
      sizeBytes: entity.sizeBytes,
      ...(url ? { url } : {}),
      ...(entity.rejectReason ? { rejectReason: entity.rejectReason as FileRejectReason } : {}),
      createdAt: entity.createdAt
    }
  }

  public toClaimedDto(entity: FileRecord): ClaimedFileDto {
    return {
      fileId: entity.id,
      purpose: entity.purpose as FilePurpose,
      visibility: entity.visibility as FileVisibility,
      fileName: entity.originalName,
      mimeType: entity.mimeType,
      sizeBytes: entity.sizeBytes,
      storageKey: entity.storageKey
    }
  }
}
