import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { S3StorageProvider } from '~/modules/file/adapters/storage/s3-storage.provider'
import { FILE_DOWNLOAD_DISPOSITION, FILE_HTTP_HEADERS } from '~/modules/file/file.constants'

const { INTERNAL_ENDPOINT, PUBLIC_ENDPOINT } = vi.hoisted(() => ({
  INTERNAL_ENDPOINT: 'http://seaweedfs:8333',
  PUBLIC_ENDPOINT: 'http://localhost:8333'
}))

vi.mock('~/config/env.config', async (importOriginal) => {
  const { env } = await importOriginal<typeof import('~/config/env.config')>()
  return {
    env: { ...env, STORAGE: { ...env.STORAGE, ENDPOINT: INTERNAL_ENDPOINT, PUBLIC_ENDPOINT } }
  }
})

const notFound = () => Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } })
const serverError = () => Object.assign(new Error('InternalError'), { $metadata: { httpStatusCode: 500 } })

describe('S3StorageProvider', () => {
  const provider = new S3StorageProvider(new ResilienceRegistry())
  const mockSend = () => vi.spyOn(S3Client.prototype, 'send')
  const sentCommand = <T>(send: ReturnType<typeof mockSend>) => send.mock.calls[0][0] as T

  afterEach(() => vi.restoreAllMocks())

  describe('presigned URLs', () => {
    it('signs browser URLs for the public endpoint, not the internal one', async () => {
      const result = await provider.presignPut('quarantine', 'f.png', 'image/png', 1234, 300)

      expect(result.url.startsWith(`${PUBLIC_ENDPOINT}/quarantine/f.png?`)).toBe(true)
    })

    it('signs Content-Length into the PUT, so the store refuses a body of another size', async () => {
      const result = await provider.presignPut('quarantine', 'f.png', 'image/png', 1234, 300)

      const signedHeaders = new URL(result.url).searchParams.get('X-Amz-SignedHeaders')
      expect(signedHeaders?.split(';')).toContain('content-length')
      expect(result).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/png' } })
    })

    it('serves a download as an attachment with its original name and a neutral type', async () => {
      const url = await provider.presignGet('private', 'f.pdf', {
        ttlSec: 900,
        disposition: FILE_DOWNLOAD_DISPOSITION.ATTACHMENT,
        contentType: 'application/pdf',
        fileName: 'bài nộp.pdf'
      })

      const params = new URL(url).searchParams
      expect(params.get('response-content-disposition')).toBe(
        `attachment; filename*=UTF-8''${encodeURIComponent('bài nộp.pdf')}`
      )
      expect(params.get('response-content-type')).toBe(FILE_HTTP_HEADERS.OCTET_STREAM)
      expect(params.get('X-Amz-Expires')).toBe('900')
    })

    it('serves playable media inline with its own type', async () => {
      const url = await provider.presignGet('private', 'f.mp3', {
        ttlSec: 900,
        disposition: FILE_DOWNLOAD_DISPOSITION.INLINE,
        contentType: 'audio/mpeg',
        fileName: 'answer.mp3'
      })

      const params = new URL(url).searchParams
      expect(params.get('response-content-disposition')).toBe('inline')
      expect(params.get('response-content-type')).toBe('audio/mpeg')
    })
  })

  describe('headObject', () => {
    it('answers the size and type of a stored object', async () => {
      const send = mockSend().mockResolvedValue({ ContentLength: 42, ContentType: 'image/png' } as never)

      expect(await provider.headObject('quarantine', 'f.png')).toEqual({ contentLength: 42, contentType: 'image/png' })
      expect(sentCommand<HeadObjectCommand>(send).input).toEqual({ Bucket: 'quarantine', Key: 'f.png' })
    })

    it('answers null when the object does not exist', async () => {
      mockSend().mockRejectedValue(notFound() as never)

      expect(await provider.headObject('quarantine', 'f.png')).toBeNull()
    })

    it('passes any other storage error on', async () => {
      mockSend().mockRejectedValue(serverError() as never)

      await expect(provider.headObject('quarantine', 'f.png')).rejects.toThrow('InternalError')
    })
  })

  describe('readRange', () => {
    it('reads only the requested bytes', async () => {
      const bytes = Uint8Array.from([1, 2, 3])
      const send = mockSend().mockResolvedValue({ Body: { transformToByteArray: async () => bytes } } as never)

      const result = await provider.readRange('quarantine', 'f.png', 0, 8191)

      expect(sentCommand<GetObjectCommand>(send).input).toMatchObject({ Range: 'bytes=0-8191' })
      expect([...result]).toEqual([1, 2, 3])
    })

    it('answers an empty buffer when the object has no body', async () => {
      mockSend().mockResolvedValue({} as never)

      expect((await provider.readRange('quarantine', 'f.png', 0, 8191)).length).toBe(0)
    })
  })

  describe('writes', () => {
    it('replaces the uploader metadata with the server metadata when copying', async () => {
      const send = mockSend().mockResolvedValue({} as never)

      await provider.copyObject('quarantine', 'f.png', 'public', 'f.png', {
        contentType: 'image/png',
        cacheControl: FILE_HTTP_HEADERS.CACHE_CONTROL_IMMUTABLE
      })

      const command = sentCommand<CopyObjectCommand>(send)
      expect(command).toBeInstanceOf(CopyObjectCommand)
      expect(command.input).toMatchObject({
        Bucket: 'public',
        Key: 'f.png',
        CopySource: 'quarantine/f.png',
        MetadataDirective: 'REPLACE',
        ContentType: 'image/png',
        CacheControl: FILE_HTTP_HEADERS.CACHE_CONTROL_IMMUTABLE
      })
    })

    it('writes the given metadata on a direct put', async () => {
      const send = mockSend().mockResolvedValue({} as never)

      await provider.putObject('private', 'f.mp3', Buffer.from('abc'), { contentType: 'audio/mpeg' })

      const command = sentCommand<PutObjectCommand>(send)
      expect(command.input).toMatchObject({
        Bucket: 'private',
        Key: 'f.mp3',
        ContentType: 'audio/mpeg',
        ContentLength: 3
      })
      expect(command.input.CacheControl).toBeUndefined()
    })

    it('treats deleting a missing object as done', async () => {
      const send = mockSend().mockRejectedValue(notFound() as never)

      await expect(provider.deleteObject('public', 'f.png')).resolves.toBeUndefined()
      expect(sentCommand<DeleteObjectCommand>(send)).toBeInstanceOf(DeleteObjectCommand)
    })

    it('passes any other delete error on', async () => {
      mockSend().mockRejectedValue(serverError() as never)

      await expect(provider.deleteObject('public', 'f.png')).rejects.toThrow('InternalError')
    })
  })
})
