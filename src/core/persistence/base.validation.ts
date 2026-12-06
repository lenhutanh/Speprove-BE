import { z, ZodRawShape, ZodTypeAny } from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'

export const createBodySchema = <T extends ZodRawShape>(fields: T) =>
  z.object({
    body: z.object(fields).strip()
  })

export const createUnionSchema = <T extends ZodTypeAny>(schema: T) =>
  z.object({
    body: schema
  })

export const updateBodySchema = <T extends ZodRawShape>(fields: T) =>
  z.object({
    params: z.object({
      id: objectIdSchema.optional()
    }),
    body: z.object(fields).strip()
  })

export const queryParamsSchema = <T extends ZodRawShape>(fields: T) =>
  z.object({
    query: z.object(fields).strip()
  })

export const idParamSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
})
