import { FilePurpose, FileRejectReason, FileStatus, FileVisibility } from './file.constants'
import { PresignedPutResult } from './adapters/storage/storage.provider.interface'

export interface InitUploadResponseDto {
  fileId: string
  upload: PresignedPutResult
}

export interface FileResponseDto {
  fileId: string
  status: FileStatus
  purpose: FilePurpose
  visibility: FileVisibility
  fileName: string
  mimeType: string
  sizeBytes: number
  url?: string
  rejectReason?: FileRejectReason
  createdAt?: Date
}

export interface ClaimedFileDto {
  fileId: string
  purpose: FilePurpose
  visibility: FileVisibility
  fileName: string
  mimeType: string
  sizeBytes: number
  storageKey: string
}

export interface AudioOwnerDto {
  fileId: string
  url: string
  mimeType: string
  sizeBytes: number
}
