import { CopyObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { S3StorageProvider } from '~/modules/file/adapters/storage/s3-storage.provider'
import { FILE_HTTP_HEADERS } from '~/modules/file/file.constants'

describe('S3StorageProvider', () => {
  const provider = new S3StorageProvider(new ResilienceRegistry())

  afterEach(() => vi.restoreAllMocks())

  it('signs Content-Length into the presigned PUT, so the store refuses a body of another size', async () => {
    const result = await provider.presignPut('quarantine', 'f.png', 'image/png', 1234, 300)

    const signedHeaders = new URL(result.url).searchParams.get('X-Amz-SignedHeaders')
    expect(signedHeaders?.split(';')).toContain('content-length')
    expect(result).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/png' } })
  })

  it('replaces the uploader metadata with the server metadata when copying', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never)

    await provider.copyObject('quarantine', 'f.png', 'public', 'f.png', {
      contentType: 'image/png',
      cacheControl: FILE_HTTP_HEADERS.CACHE_CONTROL_IMMUTABLE
    })

    const command = send.mock.calls[0][0] as CopyObjectCommand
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
    const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never)

    await provider.putObject('private', 'f.mp3', Buffer.from('abc'), { contentType: 'audio/mpeg' })

    const command = send.mock.calls[0][0] as PutObjectCommand
    expect(command.input).toMatchObject({
      Bucket: 'private',
      Key: 'f.mp3',
      ContentType: 'audio/mpeg',
      ContentLength: 3
    })
    expect(command.input.CacheControl).toBeUndefined()
  })
})
