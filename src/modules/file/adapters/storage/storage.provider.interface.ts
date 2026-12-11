import { FileDownloadDisposition } from '../../file.constants'

export interface PresignedPutResult {
  method: 'PUT'
  url: string
  headers: Record<string, string>
  expiresAt: string
}

export interface StorageObjectHead {
  contentLength: number
  contentType?: string
}

export interface StorageObjectMetadata {
  contentType: string
  cacheControl?: string
}

export interface PresignGetOptions {
  ttlSec: number
  disposition: FileDownloadDisposition
  contentType: string
  fileName: string
}

export interface IStorageProvider {
  presignPut(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number,
    ttlSec: number
  ): Promise<PresignedPutResult>

  presignGet(bucket: string, key: string, options: PresignGetOptions): Promise<string>

  headObject(bucket: string, key: string): Promise<StorageObjectHead | null>

  readRange(bucket: string, key: string, start: number, endInclusive: number): Promise<Buffer>

  copyObject(
    sourceBucket: string,
    sourceKey: string,
    destBucket: string,
    destKey: string,
    metadata: StorageObjectMetadata
  ): Promise<void>

  putObject(bucket: string, key: string, body: Buffer, metadata: StorageObjectMetadata): Promise<void>

  deleteObject(bucket: string, key: string): Promise<void>
}
