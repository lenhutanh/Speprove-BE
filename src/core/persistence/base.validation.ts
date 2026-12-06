import { z, ZodRawShape, ZodTypeAny } from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'

export const BASE_QUERY_FIELDS = {
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(12),
  sortBy: z.string().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
  search: z.string().optional()
}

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

export const listQuerySchema = <T extends ZodRawShape>(filterFields: T) =>
  z.object({
    query: z
      .object({
        ...BASE_QUERY_FIELDS,
        ...filterFields
      })
      .strip()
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
