import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { FilePurpose, FileRejectReason, FileStatus, FileVisibility } from './file.constants'
import type { FileType } from './file.model'

export interface FileRecord {
  id: string
  ownerId?: string | null
  purpose: string
  visibility: string
  status: string
  storageKey: string
  originalName: string
  mimeType: string
  sizeBytes: number
  checksumSha256?: string | null
  rejectReason?: string | null
  claimedAt?: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface CreateFileRecordInput {
  ownerId: string | null
  purpose: FilePurpose
  visibility: FileVisibility
  status: FileStatus
  extension: string
  originalName: string
  mimeType: string
  sizeBytes: number
  claimedAt: Date | null
}

export interface PendingTransitionUpdate {
  status: FileStatus
  sizeBytes?: number
  mimeType?: string
  checksumSha256?: string | null
  rejectReason?: FileRejectReason | null
}

export interface IFileRepository extends IBaseRepository<FileType> {
  createWithKey(input: CreateFileRecordInput): Promise<FileRecord>
  findByIdAndOwner(id: string, ownerId: string): Promise<FileRecord | null>
  countUnclaimedByOwner(ownerId: string): Promise<number>
  transitionFromPending(id: string, ownerId: string, update: PendingTransitionUpdate): Promise<FileRecord | null>
  findManyByIds(ids: string[]): Promise<FileRecord[]>
  findReadyPublicByIds(ids: string[]): Promise<Pick<FileRecord, 'id' | 'storageKey'>[]>
  claimManyUnclaimed(ids: string[], ownerId: string, purpose: FilePurpose, claimedAt: Date): Promise<number>
  markDeletedMany(ids: string[]): Promise<number>
  findCleanupCandidates(pendingBefore: Date, unclaimedBefore: Date, limit: number): Promise<FileRecord[]>
  expireUnclaimed(ids: string[]): Promise<string[]>
  deletePurgedByIds(ids: string[]): Promise<number>
}
