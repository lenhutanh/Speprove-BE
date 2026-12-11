import { inject, singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { EdgeTTSProvider } from '~/modules/tts/adapters/edge-tts.provider'
import { IStorageProvider, StorageObjectMetadata } from './adapters/storage/storage.provider.interface'
import {
  FILE_HTTP_HEADERS,
  FILE_LIMITS,
  FILE_PURPOSE,
  FILE_PURPOSE_RULES,
  FILE_REJECT_REASON,
  FILE_STATUS,
  FILE_TOKENS,
  FILE_VISIBILITY,
  FilePurpose,
  FileRejectReason
} from './file.constants'
import { AudioOwnerDto, ClaimedFileDto, FileResponseDto, InitUploadResponseDto } from './file.dto'
import { FileMapper } from './file.mapper'
import { FileRecord, IFileRepository } from './file.repository.interface'
import { buildPublicFileUrl } from './file.util'
import { InitUploadInput } from './file.validation'
import {
  detectMagicMime,
  extractExtension,
  normalizeContentType,
  sanitizeFileName
} from './validation/file-signature.detector'

export interface StoreBufferInput {
  purpose: FilePurpose
  originalName: string
  mimeType: string
  ownerId?: string
}

@singleton()
export class FileService {
  constructor(
    @inject(TOKENS.IFileRepository)
    private readonly fileRepository: IFileRepository,
    @inject(FILE_TOKENS.IStorageProvider)
    private readonly storageProvider: IStorageProvider,
    private readonly fileMapper: FileMapper,
    private readonly edgeTtsProvider: EdgeTTSProvider
  ) {}

  public async initUpload(ownerId: string, input: InitUploadInput): Promise<InitUploadResponseDto> {
    const purpose: FilePurpose = input.purpose
    const rule = FILE_PURPOSE_RULES[purpose]
    if (!rule) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Unsupported file purpose')
    }

    const sanitizedName = sanitizeFileName(input.fileName)
    const normalizedMime = normalizeContentType(input.contentType)
    const ext = extractExtension(sanitizedName)

    const matchedType = rule.allowedTypes.find(
      (allowed) => allowed.mime === normalizedMime && allowed.extensions.includes(ext)
    )
    if (!matchedType) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'File type or extension is not allowed for this purpose')
    }

    if (input.sizeBytes <= 0 || input.sizeBytes > rule.maxSizeBytes) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'File size exceeds the allowed limit')
    }

    const unclaimedCount = await this.fileRepository.countUnclaimedByOwner(ownerId)
    if (unclaimedCount >= FILE_LIMITS.MAX_UNCLAIMED_PER_USER) {
      throw new AppError(ERROR_CODES.TOO_MANY_REQUESTS, 'Too many uploaded files are not used yet')
    }

    const created = await this.fileRepository.createWithKey({
      ownerId,
      purpose,
      visibility: rule.visibility,
      status: FILE_STATUS.PENDING_UPLOAD,
      extension: ext,
      originalName: sanitizedName,
      mimeType: normalizedMime,
      sizeBytes: input.sizeBytes,
      claimedAt: null
    })

    const upload = await this.storageProvider.presignPut(
      env.STORAGE.BUCKETS.QUARANTINE,
      created.storageKey,
      normalizedMime,
      input.sizeBytes,
      env.STORAGE.PRESIGN_PUT_TTL_SEC
    )

    return {
      fileId: created.id,
      upload
    }
  }

  public async completeUpload(ownerId: string, fileId: string): Promise<FileResponseDto> {
    const file = await this.fileRepository.findByIdAndOwner(fileId, ownerId)
    if (!file) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'File not found')
    }

    if (file.status === FILE_STATUS.READY || file.status === FILE_STATUS.REJECTED) {
      const url = file.status === FILE_STATUS.READY ? await this.resolveUrl(file) : undefined
      return this.fileMapper.toResponse(file, url)
    }

    if (file.status !== FILE_STATUS.PENDING_UPLOAD) {
      throw new AppError(ERROR_CODES.CONFLICT, 'File upload is no longer active')
    }

    const purpose = file.purpose as FilePurpose
    const rule = FILE_PURPOSE_RULES[purpose]
    const quarantineBucket = env.STORAGE.BUCKETS.QUARANTINE

    const head = await this.storageProvider.headObject(quarantineBucket, file.storageKey)
    if (!head) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Uploaded object not found in staging bucket')
    }

    if (head.contentLength <= 0 || head.contentLength > rule.maxSizeBytes) {
      return await this.rejectUpload(ownerId, file, FILE_REJECT_REASON.SIZE_MISMATCH)
    }

    const headBytes = await this.storageProvider.readRange(
      quarantineBucket,
      file.storageKey,
      0,
      FILE_LIMITS.MAGIC_BYTES_READ_SIZE - 1
    )

    const allowedRule = rule.allowedTypes.find((type) => type.mime === file.mimeType)
    const detectedMime = allowedRule ? await detectMagicMime(headBytes, allowedRule) : null
    if (!detectedMime) {
      return await this.rejectUpload(ownerId, file, FILE_REJECT_REASON.INVALID_FILE_TYPE)
    }

    const destBucket = this.getDestinationBucket(file.visibility)
    await this.storageProvider.copyObject(
      quarantineBucket,
      file.storageKey,
      destBucket,
      file.storageKey,
      this.buildObjectMetadata(file.visibility, detectedMime)
    )

    const updated = await this.fileRepository.transitionFromPending(fileId, ownerId, {
      status: FILE_STATUS.READY,
      sizeBytes: head.contentLength,
      mimeType: detectedMime
    })

    void this.deleteQuarantineBestEffort(file.storageKey)

    const finalEntity = updated ?? (await this.fileRepository.findByIdAndOwner(fileId, ownerId))
    if (!finalEntity) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'File not found')
    }

    const url = finalEntity.status === FILE_STATUS.READY ? await this.resolveUrl(finalEntity) : undefined
    return this.fileMapper.toResponse(finalEntity, url)
  }

  public async getById(ownerId: string, fileId: string): Promise<FileResponseDto> {
    const file = await this.fileRepository.findByIdAndOwner(fileId, ownerId)
    if (!file) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'File not found')
    }

    const url = file.status === FILE_STATUS.READY ? await this.resolveUrl(file) : undefined
    return this.fileMapper.toResponse(file, url)
  }

  public async claimFiles(ownerId: string, purpose: FilePurpose, fileIds: string[]): Promise<ClaimedFileDto[]> {
    const uniqueIds = Array.from(new Set(fileIds))
    if (uniqueIds.length === 0) {
      return []
    }

    const files = await this.fileRepository.findManyByIds(uniqueIds)
    if (files.length !== uniqueIds.length) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'One or more files were not found')
    }

    for (const file of files) {
      if (file.ownerId !== ownerId) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'One or more files were not found')
      }
      if (file.status !== FILE_STATUS.READY) {
        throw new AppError(ERROR_CODES.CONFLICT, 'File is not ready to be claimed')
      }
      if (file.purpose !== purpose) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'File purpose mismatch')
      }
    }

    await this.fileRepository.claimManyUnclaimed(uniqueIds, ownerId, purpose, new Date())
    return files.map((file) => this.fileMapper.toClaimedDto(file))
  }

  public async getDownloadUrl(fileId: string, options?: { ownerId?: string }): Promise<string> {
    const file = await this.fileRepository.findById(fileId)
    if (!file || file.status !== FILE_STATUS.READY) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'File not found')
    }

    if (file.visibility === FILE_VISIBILITY.PRIVATE && options?.ownerId && file.ownerId !== options.ownerId) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'File not found')
    }

    return await this.resolveUrl(file as unknown as FileRecord)
  }

  public async getAudioForOwner(fileId: string, ownerId: string): Promise<AudioOwnerDto> {
    const file = await this.fileRepository.findByIdAndOwner(fileId, ownerId)
    if (!file || file.status !== FILE_STATUS.READY) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'File not found')
    }

    const url = await this.resolveUrl(file)
    return {
      fileId: file.id,
      url,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes
    }
  }

  public async storeBuffer(buffer: Buffer, input: StoreBufferInput): Promise<FileRecord & { url: string }> {
    const rule = FILE_PURPOSE_RULES[input.purpose]
    if (!rule) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Unsupported file purpose')
    }

    const sanitizedName = sanitizeFileName(input.originalName)
    const ext = extractExtension(sanitizedName) || 'bin'
    const normalizedMime = normalizeContentType(input.mimeType)
    const destBucket = this.getDestinationBucket(rule.visibility)

    const entity = await this.fileRepository.createWithKey({
      ownerId: input.ownerId ?? null,
      purpose: input.purpose,
      visibility: rule.visibility,
      status: FILE_STATUS.READY,
      extension: ext,
      originalName: sanitizedName,
      mimeType: normalizedMime,
      sizeBytes: buffer.length,
      claimedAt: new Date()
    })

    await this.storageProvider.putObject(
      destBucket,
      entity.storageKey,
      buffer,
      this.buildObjectMetadata(rule.visibility, normalizedMime)
    )

    const url = await this.resolveUrl(entity)
    return { ...entity, url }
  }

  public async markDeleted(fileIds: string[]): Promise<number> {
    return await this.fileRepository.markDeletedMany(fileIds)
  }

  /** @deprecated Removed by `refactor/practice` */
  public async findById(id: string): Promise<FileRecord & { url: string }> {
    const file = (await this.fileRepository.findById(id)) as unknown as FileRecord | null
    if (!file) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'File not found')
    }
    const url = file.status === FILE_STATUS.READY ? await this.resolveUrl(file) : ''
    return { ...file, url }
  }

  /** @deprecated Removed by `refactor/tts` */
  public async generateAndSaveAudio(data: {
    text: string
    voiceCode: string
    speed: number
    pitch: number
    folder: string
  }) {
    const { buffer } = await this.edgeTtsProvider.textToSpeech(data.text, data.voiceCode, data.speed, data.pitch)

    return await this.storeBuffer(buffer, {
      purpose: FILE_PURPOSE.TTS_AUDIO,
      originalName: 'audio.mp3',
      mimeType: 'audio/mpeg'
    })
  }

  private async rejectUpload(ownerId: string, file: FileRecord, reason: FileRejectReason): Promise<FileResponseDto> {
    const updated = await this.fileRepository.transitionFromPending(file.id, ownerId, {
      status: FILE_STATUS.REJECTED,
      rejectReason: reason
    })
    void this.deleteQuarantineBestEffort(file.storageKey)
    const target = updated ?? { ...file, status: FILE_STATUS.REJECTED, rejectReason: reason }
    return this.fileMapper.toResponse(target)
  }

  private async deleteQuarantineBestEffort(storageKey: string): Promise<void> {
    try {
      await this.storageProvider.deleteObject(env.STORAGE.BUCKETS.QUARANTINE, storageKey)
    } catch (error) {
      logger.warn(
        { err: error, storageKey },
        'Failed to delete staging object from quarantine; lifecycle will expire it'
      )
    }
  }

  private buildObjectMetadata(visibility: string, contentType: string): StorageObjectMetadata {
    // Public keys are never overwritten (a new upload gets a new fileId), so the CDN may cache them forever
    if (visibility === FILE_VISIBILITY.PUBLIC) {
      return { contentType, cacheControl: FILE_HTTP_HEADERS.CACHE_CONTROL_IMMUTABLE }
    }
    return { contentType }
  }

  private getDestinationBucket(visibility: string): string {
    return visibility === FILE_VISIBILITY.PUBLIC ? env.STORAGE.BUCKETS.PUBLIC : env.STORAGE.BUCKETS.PRIVATE
  }

  private async resolveUrl(file: FileRecord): Promise<string> {
    if (file.visibility === FILE_VISIBILITY.PUBLIC) {
      return buildPublicFileUrl(file.storageKey)
    }

    const rule = FILE_PURPOSE_RULES[file.purpose as FilePurpose]
    return await this.storageProvider.presignGet(env.STORAGE.BUCKETS.PRIVATE, file.storageKey, {
      ttlSec: env.STORAGE.PRESIGN_GET_TTL_SEC,
      disposition: rule.downloadDisposition,
      contentType: file.mimeType,
      fileName: file.originalName
    })
  }
}
