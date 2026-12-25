import { z } from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { generateSlug } from '~/modules/content/slugify.util'
import { duplicateIndexes, objectIdSchema } from '~/core/utils/validators.util'
import { CONTENT_DIFFICULTY } from '../content-difficulty.constants'
import { themeFilterSchema, themeSlugSchema } from '../theme/theme.validation'
import { TOPIC_LIMITS, TOPIC_MESSAGES, TOPIC_STATUS } from './topic.constants'

export const topicNameSchema = z.string().trim().min(TOPIC_LIMITS.NAME_MIN).max(TOPIC_LIMITS.NAME_MAX)

export const createTopicSchema = createBodySchema({
  name: topicNameSchema,
  difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
  themeId: objectIdSchema.nullable().optional()
})

export const importTopicsSchema = createBodySchema({
  names: z
    .array(topicNameSchema)
    .min(1)
    .max(TOPIC_LIMITS.IMPORT_MAX)
    .superRefine((names, ctx) => {
      for (const index of duplicateIndexes(names, generateSlug)) {
        ctx.addIssue({ code: 'custom', path: [index], message: TOPIC_MESSAGES.IMPORT_DUPLICATE })
      }
    }),
  difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
  theme: themeSlugSchema.optional()
})

export const updateTopicSchema = updateBodySchema({
  name: topicNameSchema,
  difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
  themeId: objectIdSchema.nullable().optional()
})

export const updateTopicStatusSchema = updateBodySchema({
  status: z.enum([TOPIC_STATUS.ACTIVE, TOPIC_STATUS.INACTIVE])
})

export const TOPIC_LIST = defineList({
  pagination: 'offset',
  filters: {
    status: z.enum(TOPIC_STATUS).optional(),
    difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
    themeId: themeFilterSchema.optional()
  },
  searchable: ['name'],
  sortable: ['createdAt', 'name'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getTopicsSchema = TOPIC_LIST.requestSchema
