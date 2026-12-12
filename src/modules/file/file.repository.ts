import { Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { FILE_LIMITS, FILE_STATUS, FILE_VISIBILITY, FilePurpose } from './file.constants'
import { File, FileType } from './file.model'
import {
  CreateFileRecordInput,
  FileRecord,
  IFileRepository,
  PendingTransitionUpdate
} from './file.repository.interface'

export class FileRepository extends BaseRepository<FileType> implements IFileRepository {
  constructor() {
    super(File)
  }

  public async createWithKey(input: CreateFileRecordInput): Promise<FileRecord> {
    const fileId = new Types.ObjectId()
    const storageKey = `${fileId.toString()}.${input.extension}`
    return (await this.create({
      _id: fileId,
      ownerId: input.ownerId,
      purpose: input.purpose,
      visibility: input.visibility,
      status: input.status,
      storageKey,
      originalName: input.originalName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      claimedAt: input.claimedAt
    } as unknown as FileType)) as unknown as FileRecord
  }

  public async findByIdAndOwner(id: string, ownerId: string): Promise<FileRecord | null> {
    return (await this.findOne({ _id: id, ownerId })) as unknown as FileRecord | null
  }

  public async countUnclaimedByOwner(ownerId: string): Promise<number> {
    return await this.count({
      ownerId,
      $or: [{ status: FILE_STATUS.PENDING_UPLOAD }, { status: FILE_STATUS.READY, claimedAt: null }]
    })
  }

  public async transitionFromPending(
    id: string,
    ownerId: string,
    update: PendingTransitionUpdate
  ): Promise<FileRecord | null> {
    return (await this.updateOne(
      { _id: id, ownerId, status: FILE_STATUS.PENDING_UPLOAD },
      { $set: update }
    )) as unknown as FileRecord | null
  }

  public async findManyByIds(ids: string[]): Promise<FileRecord[]> {
    if (ids.length === 0) return []
    return (await this.findMany(
      { _id: { $in: ids } },
      { limit: Math.min(ids.length, FILE_LIMITS.MAX_CLAIM_BATCH_SIZE) }
    )) as unknown as FileRecord[]
  }

  public async findReadyPublicByIds(ids: string[]): Promise<Pick<FileRecord, 'id' | 'storageKey'>[]> {
    if (ids.length === 0) return []
    return (await this.findMany(
      { _id: { $in: ids }, status: FILE_STATUS.READY, visibility: FILE_VISIBILITY.PUBLIC },
      { limit: ids.length, select: 'storageKey' }
    )) as unknown as Pick<FileRecord, 'id' | 'storageKey'>[]
  }

  public async claimManyUnclaimed(
    ids: string[],
    ownerId: string,
    purpose: FilePurpose,
    claimedAt: Date
  ): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.updateMany(
      {
        _id: { $in: ids },
        ownerId,
        purpose,
        status: FILE_STATUS.READY,
        claimedAt: null
      },
      { $set: { claimedAt } }
    )
    return result.modified
  }

  public async markDeletedMany(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.updateMany(
      { _id: { $in: ids }, status: { $ne: FILE_STATUS.DELETED } },
      { $set: { status: FILE_STATUS.DELETED } }
    )
    return result.modified
  }

  public async findCleanupCandidates(pendingBefore: Date, unclaimedBefore: Date, limit: number): Promise<FileRecord[]> {
    return (await this.findMany(
      {
        $or: [
          { status: FILE_STATUS.PENDING_UPLOAD, createdAt: { $lt: pendingBefore } },
          { status: FILE_STATUS.READY, claimedAt: null, createdAt: { $lt: unclaimedBefore } },
          { status: FILE_STATUS.DELETED }
        ]
      },
      { sort: { createdAt: 1 }, limit }
    )) as unknown as FileRecord[]
  }

  public async expireUnclaimed(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return []
    await this.updateMany(
      {
        _id: { $in: ids },
        status: { $in: [FILE_STATUS.PENDING_UPLOAD, FILE_STATUS.READY] },
        claimedAt: null
      },
      { $set: { status: FILE_STATUS.EXPIRED } }
    )
    const expired = await this.findMany(
      { _id: { $in: ids }, status: FILE_STATUS.EXPIRED },
      { select: '_id', limit: ids.length }
    )
    return expired.map((file) => file.id)
  }

  public async deletePurgedByIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0
    return await this.hardDeleteMany({ _id: { $in: ids }, status: FILE_STATUS.DELETED })
  }
}
