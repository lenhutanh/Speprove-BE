import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { FILE_DOWNLOAD_DISPOSITION, FILE_HTTP_HEADERS, FILE_RESILIENCE } from '../../file.constants'
import {
  IStorageProvider,
  PresignedPutResult,
  PresignGetOptions,
  StorageObjectHead,
  StorageObjectMetadata
} from './storage.provider.interface'

const NOT_FOUND_HTTP_STATUS = 404
const NOT_FOUND_ERROR_NAMES = new Set(['NotFound', 'NoSuchKey'])

@singleton()
export class S3StorageProvider implements IStorageProvider {
  private readonly internalClient: S3Client
  private readonly presignerClient: S3Client
  private readonly resilience: ResilienceClient

  constructor(resilienceRegistry: ResilienceRegistry) {
    this.internalClient = this.createS3Client(env.STORAGE.ENDPOINT)
    this.presignerClient =
      env.STORAGE.PUBLIC_ENDPOINT && env.STORAGE.PUBLIC_ENDPOINT !== env.STORAGE.ENDPOINT
        ? this.createS3Client(env.STORAGE.PUBLIC_ENDPOINT)
        : this.internalClient

    this.resilience = resilienceRegistry.getOrCreate(FILE_RESILIENCE.SERVICE_NAME, {
      timeoutMs: env.STORAGE.TIMEOUT_MS,
      failureThreshold: FILE_RESILIENCE.FAILURE_THRESHOLD,
      halfOpenAfterMs: FILE_RESILIENCE.HALF_OPEN_AFTER_MS
    })
  }

  private createS3Client(endpoint?: string): S3Client {
    return new S3Client({
      region: env.STORAGE.REGION,
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle: env.STORAGE.FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.STORAGE.ACCESS_KEY,
        secretAccessKey: env.STORAGE.SECRET_KEY
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED'
    })
  }

  public async presignPut(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number,
    ttlSec: number
  ): Promise<PresignedPutResult> {
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes
    })

    const url = await getSignedUrl(this.presignerClient, command, { expiresIn: ttlSec })
    const expiresAt = new Date(Date.now() + ttlSec * 1000).toISOString()

    return {
      method: 'PUT',
      url,
      headers: {
        'Content-Type': contentType
      },
      expiresAt
    }
  }

  public async presignGet(bucket: string, key: string, options: PresignGetOptions): Promise<string> {
    const encodedName = encodeURIComponent(options.fileName)
    const contentDisposition =
      options.disposition === FILE_DOWNLOAD_DISPOSITION.ATTACHMENT
        ? `${FILE_DOWNLOAD_DISPOSITION.ATTACHMENT}; filename*=UTF-8''${encodedName}`
        : FILE_DOWNLOAD_DISPOSITION.INLINE

    const responseContentType =
      options.disposition === FILE_DOWNLOAD_DISPOSITION.ATTACHMENT
        ? FILE_HTTP_HEADERS.OCTET_STREAM
        : options.contentType

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: contentDisposition,
      ResponseContentType: responseContentType
    })

    return await getSignedUrl(this.presignerClient, command, { expiresIn: options.ttlSec })
  }

  public async headObject(bucket: string, key: string): Promise<StorageObjectHead | null> {
    try {
      const result = await this.resilience.execute(({ signal }) =>
        this.internalClient.send(new HeadObjectCommand({ Bucket: bucket, Key: key }), {
          abortSignal: signal
        })
      )

      return {
        contentLength: result.ContentLength ?? 0,
        contentType: result.ContentType
      }
    } catch (error) {
      if (this.isNotFoundError(error)) {
        return null
      }
      throw error
    }
  }

  public async readRange(bucket: string, key: string, start: number, endInclusive: number): Promise<Buffer> {
    return await this.resilience.execute(async ({ signal }) => {
      const result = await this.internalClient.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          Range: `bytes=${start}-${endInclusive}`
        }),
        { abortSignal: signal }
      )

      if (!result.Body) {
        return Buffer.alloc(0)
      }

      const bytes = await result.Body.transformToByteArray()
      return Buffer.from(bytes)
    })
  }

  public async copyObject(
    sourceBucket: string,
    sourceKey: string,
    destBucket: string,
    destKey: string,
    metadata: StorageObjectMetadata
  ): Promise<void> {
    const encodedSourceKey = sourceKey.split('/').map(encodeURIComponent).join('/')
    await this.resilience.execute(({ signal }) =>
      this.internalClient.send(
        new CopyObjectCommand({
          Bucket: destBucket,
          Key: destKey,
          CopySource: `${sourceBucket}/${encodedSourceKey}`,
          // REPLACE drops the uploader's metadata, so the server decides the headers the object is served with
          MetadataDirective: 'REPLACE',
          ContentType: metadata.contentType,
          CacheControl: metadata.cacheControl
        }),
        { abortSignal: signal }
      )
    )
  }

  public async putObject(bucket: string, key: string, body: Buffer, metadata: StorageObjectMetadata): Promise<void> {
    await this.resilience.execute(({ signal }) =>
      this.internalClient.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: metadata.contentType,
          CacheControl: metadata.cacheControl,
          ContentLength: body.length
        }),
        { abortSignal: signal }
      )
    )
  }

  public async deleteObject(bucket: string, key: string): Promise<void> {
    try {
      await this.resilience.execute(({ signal }) =>
        this.internalClient.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), {
          abortSignal: signal
        })
      )
    } catch (error) {
      if (this.isNotFoundError(error)) {
        return
      }
      throw error
    }
  }

  private isNotFoundError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false
    }
    const err = error as { name?: string; $metadata?: { httpStatusCode?: number } }
    return (
      (err.name ? NOT_FOUND_ERROR_NAMES.has(err.name) : false) ||
      err.$metadata?.httpStatusCode === NOT_FOUND_HTTP_STATUS
    )
  }
}
