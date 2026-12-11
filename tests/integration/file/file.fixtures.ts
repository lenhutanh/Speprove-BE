import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { env } from '~/config/env.config'
import { InMemoryStorageProvider } from '~/modules/file/adapters/storage/in-memory-storage.provider'
import { FILE_PURPOSE, FILE_TOKENS } from '~/modules/file/file.constants'
import { File } from '~/modules/file/file.model'
import { InitUploadInput } from '~/modules/file/file.validation'
import { FileService } from '~/modules/file/public'
import { accessTokenForUser } from '../../support/tokens'

export const OWNER = '507f1f77bcf86cd799439011'
export const STRANGER = '507f1f77bcf86cd799439022'
export const BASE = '/api/v1/file'

export const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89
])
export const MP3_BYTES = Buffer.from([
  0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00
])
export const TEXT_BYTES = Buffer.from('console.log("not an image")')

export interface Sample {
  purpose: InitUploadInput['purpose']
  fileName: string
  extension: string
  contentType: string
  bytes: Buffer
}

export const AVATAR: Sample = {
  purpose: FILE_PURPOSE.AVATAR,
  fileName: 'avatar.png',
  extension: 'png',
  contentType: 'image/png',
  bytes: PNG_BYTES
}
export const ANSWER: Sample = {
  purpose: FILE_PURPOSE.SPEAKING_AUDIO,
  fileName: 'answer.mp3',
  extension: 'mp3',
  contentType: 'audio/mpeg',
  bytes: MP3_BYTES
}

export const as = (userId: string) => ({ Authorization: `Bearer ${accessTokenForUser(userId)}` })

export const fileService = () => container.resolve(FileService)
export const storage = () => container.resolve<InMemoryStorageProvider>(FILE_TOKENS.IStorageProvider)

export const startUpload = async (ownerId: string, sample: Sample): Promise<string> => {
  const { fileId } = await fileService().initUpload(ownerId, {
    fileName: sample.fileName,
    contentType: sample.contentType,
    sizeBytes: sample.bytes.length,
    purpose: sample.purpose
  })
  return fileId
}

export const putInQuarantine = (fileId: string, sample: Sample, bytes = sample.bytes): void => {
  storage().seedObject(env.STORAGE.BUCKETS.QUARANTINE, `${fileId}.${sample.extension}`, bytes, sample.contentType)
}

export const uploadReady = async (ownerId: string, sample: Sample): Promise<string> => {
  const fileId = await startUpload(ownerId, sample)
  putInQuarantine(fileId, sample)
  await fileService().completeUpload(ownerId, fileId)
  return fileId
}

export const makeOlderThan = async (fileId: string, ageMs: number): Promise<void> => {
  await File.collection.updateOne(
    { _id: new Types.ObjectId(fileId) },
    { $set: { createdAt: new Date(Date.now() - ageMs - 60_000) } }
  )
}

export const statusOf = async (fileId: string) => (await File.findById(fileId).lean())?.status
