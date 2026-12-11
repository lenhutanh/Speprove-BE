import 'dotenv/config'
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketLifecycleConfigurationCommand,
  S3Client
} from '@aws-sdk/client-s3'
import { env } from '~/config/env.config'
import { logger } from '~/core/logging/logger'

const QUARANTINE_LIFECYCLE_DAYS = 1
const CORS_MAX_AGE_SECONDS = 3600
const NOT_FOUND_HTTP_STATUS = 404
const ALREADY_EXISTS_CODES = new Set(['BucketAlreadyOwnedByYou', 'BucketAlreadyExists'])

function createAdminS3Client(): S3Client {
  return new S3Client({
    region: env.STORAGE.REGION,
    ...(env.STORAGE.ENDPOINT ? { endpoint: env.STORAGE.ENDPOINT } : {}),
    forcePathStyle: env.STORAGE.FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: env.STORAGE.ACCESS_KEY,
      secretAccessKey: env.STORAGE.SECRET_KEY
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED'
  })
}

async function ensureBucket(client: S3Client, bucket: string): Promise<void> {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }))
    logger.info({ bucket }, 'Bucket already exists')
    return
  } catch (error) {
    const err = error as { name?: string; $metadata?: { httpStatusCode?: number } }
    const isNotFound = err.name === 'NotFound' || err.$metadata?.httpStatusCode === NOT_FOUND_HTTP_STATUS
    if (!isNotFound) {
      throw error
    }
  }

  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }))
    logger.info({ bucket }, 'Bucket created')
  } catch (error) {
    const err = error as { name?: string }
    if (err.name && ALREADY_EXISTS_CODES.has(err.name)) {
      logger.info({ bucket }, 'Bucket already exists')
      return
    }
    throw error
  }
}

async function applyQuarantineCors(client: S3Client, bucket: string): Promise<void> {
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: env.CORS_ORIGINS,
            AllowedMethods: ['PUT'],
            AllowedHeaders: ['content-type', 'content-length'],
            MaxAgeSeconds: CORS_MAX_AGE_SECONDS
          }
        ]
      }
    })
  )
  logger.info({ bucket, origins: env.CORS_ORIGINS }, 'Applied CORS policy on quarantine bucket')
}

async function applyQuarantineLifecycle(client: S3Client, bucket: string): Promise<void> {
  await client.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket: bucket,
      LifecycleConfiguration: {
        Rules: [
          {
            ID: `expire-quarantine-${QUARANTINE_LIFECYCLE_DAYS}d`,
            Filter: { Prefix: '' },
            Status: 'Enabled',
            Expiration: { Days: QUARANTINE_LIFECYCLE_DAYS }
          }
        ]
      }
    })
  )
  logger.info({ bucket, days: QUARANTINE_LIFECYCLE_DAYS }, 'Applied lifecycle expiration on quarantine bucket')
}

async function main(): Promise<void> {
  const client = createAdminS3Client()
  const { QUARANTINE, PRIVATE, PUBLIC } = env.STORAGE.BUCKETS

  await ensureBucket(client, QUARANTINE)
  await ensureBucket(client, PRIVATE)
  await ensureBucket(client, PUBLIC)

  await applyQuarantineCors(client, QUARANTINE)
  await applyQuarantineLifecycle(client, QUARANTINE)

  logger.info('Storage buckets initialized successfully')
}

main().catch((error) => {
  logger.error({ err: error }, 'Failed to initialize storage buckets')
  process.exit(1)
})
