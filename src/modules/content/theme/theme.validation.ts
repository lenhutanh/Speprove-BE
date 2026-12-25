import { z } from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { duplicateIndexes, objectIdSchema } from '~/core/utils/validators.util'
import { generateSlug } from '~/modules/content/slugify.util'
import { NO_THEME, THEME_LIMITS, THEME_MESSAGES, THEME_STATUS } from './theme.constants'

/** Names a theme in an import */
export const themeSlugSchema = z.string().trim().min(1).max(THEME_LIMITS.SLUG_MAX)

export const themeFilterSchema = z.union([objectIdSchema, z.literal(NO_THEME)])

const themeNameSchema = z
  .string()
  .trim()
  .min(THEME_LIMITS.NAME_MIN)
  .max(THEME_LIMITS.NAME_MAX)
  .refine((name) => generateSlug(name) !== '', THEME_MESSAGES.NO_SLUG)

export const createThemeSchema = createBodySchema({ name: themeNameSchema })

export const updateThemeSchema = updateBodySchema({ name: themeNameSchema })

export const updateThemeStatusSchema = updateBodySchema({ status: z.enum(THEME_STATUS) })

export const orderThemesSchema = createBodySchema({
  ids: z
    .array(objectIdSchema)
    .min(1)
    .max(THEME_LIMITS.MAX)
    .superRefine((ids, ctx) => {
      for (const index of duplicateIndexes(ids, (id) => id.toLowerCase())) {
        ctx.addIssue({ code: 'custom', path: [index], message: THEME_MESSAGES.ORDER_DUPLICATE })
      }
    })
})

export const THEME_LIST = defineList({
  pagination: 'none',
  cap: THEME_LIMITS.MAX,
  defaultSort: { field: 'order', order: 'asc' }
})
