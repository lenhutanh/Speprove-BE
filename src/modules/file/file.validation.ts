import { z } from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { CLIENT_UPLOAD_PURPOSES, FILE_LIMITS } from './file.constants'

export const initUploadSchema = createBodySchema({
  fileName: z.string().trim().min(1).max(FILE_LIMITS.MAX_FILE_NAME_LENGTH),
  contentType: z.string().trim().min(1).max(FILE_LIMITS.MAX_CONTENT_TYPE_LENGTH),
  sizeBytes: z.number().int().positive(),
  purpose: z.enum(CLIENT_UPLOAD_PURPOSES)
})

export type InitUploadInput = z.infer<typeof initUploadSchema>['body']
