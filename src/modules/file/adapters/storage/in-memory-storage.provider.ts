import { singleton } from 'tsyringe'
import {
  IStorageProvider,
  PresignedPutResult,
  PresignGetOptions,
  StorageObjectHead,
  StorageObjectMetadata
} from './storage.provider.interface'

interface StoredObject extends StorageObjectMetadata {
  body: Buffer
}

@singleton()
export class InMemoryStorageProvider implements IStorageProvider {
  private readonly buckets = new Map<string, Map<string, StoredObject>>()

  public clear(): void {
    this.buckets.clear()
  }

  public seedObject(bucket: string, key: string, body: Buffer, contentType: string): void {
    this.getBucket(bucket).set(key, { body: Buffer.from(body), contentType })
  }

  public hasObject(bucket: string, key: string): boolean {
    return this.getBucket(bucket).has(key)
  }

  public getObject(bucket: string, key: string): StoredObject | undefined {
    return this.getBucket(bucket).get(key)
  }

  public async presignPut(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number,
    ttlSec: number
  ): Promise<PresignedPutResult> {
    const expiresAt = new Date(Date.now() + ttlSec * 1000).toISOString()
    return {
      method: 'PUT',
      url: `https://in-memory.storage.local/${bucket}/${key}?size=${sizeBytes}`,
      headers: {
        'Content-Type': contentType
      },
      expiresAt
    }
  }

  public async presignGet(bucket: string, key: string, options: PresignGetOptions): Promise<string> {
    const params = new URLSearchParams({
      disposition: options.disposition,
      contentType: options.contentType,
      ttl: String(options.ttlSec)
    })
    return `https://in-memory.storage.local/${bucket}/${key}?${params.toString()}`
  }

  public async headObject(bucket: string, key: string): Promise<StorageObjectHead | null> {
    const obj = this.getBucket(bucket).get(key)
    if (!obj) {
      return null
    }
    return {
      contentLength: obj.body.length,
      contentType: obj.contentType
    }
  }

  public async readRange(bucket: string, key: string, start: number, endInclusive: number): Promise<Buffer> {
    const obj = this.getBucket(bucket).get(key)
    if (!obj) {
      throw new Error(`Object not found in memory storage: ${bucket}/${key}`)
    }
    return obj.body.subarray(start, endInclusive + 1)
  }

  public async copyObject(
    sourceBucket: string,
    sourceKey: string,
    destBucket: string,
    destKey: string,
    metadata: StorageObjectMetadata
  ): Promise<void> {
    const obj = this.getBucket(sourceBucket).get(sourceKey)
    if (!obj) {
      throw new Error(`Source object not found in memory storage: ${sourceBucket}/${sourceKey}`)
    }
    this.getBucket(destBucket).set(destKey, { ...metadata, body: Buffer.from(obj.body) })
  }

  public async putObject(bucket: string, key: string, body: Buffer, metadata: StorageObjectMetadata): Promise<void> {
    this.getBucket(bucket).set(key, { ...metadata, body: Buffer.from(body) })
  }

  public async deleteObject(bucket: string, key: string): Promise<void> {
    this.getBucket(bucket).delete(key)
  }

  private getBucket(name: string): Map<string, StoredObject> {
    let bucket = this.buckets.get(name)
    if (!bucket) {
      bucket = new Map<string, StoredObject>()
      this.buckets.set(name, bucket)
    }
    return bucket
  }
}
