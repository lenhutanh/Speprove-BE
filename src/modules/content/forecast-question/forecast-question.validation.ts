import z from 'zod'
import { createBodySchema, listQuerySchema } from '~/core/persistence/base.validation'
import { PART2_CATEGORY, PART_KIND } from '../question/question.constants'
import { PART_GROUP } from '../forecast/forecast.constants'
import { objectIdSchema } from '~/core/utils/validators.util'

export const forecastQuestionQuerySchema = listQuerySchema({
  forecastId: objectIdSchema,
  forecastTopicId: objectIdSchema.optional(),
  part: z.nativeEnum(PART_GROUP).optional(),
  category: z.nativeEnum(PART2_CATEGORY).optional()
})

export const getAttemptsOfQuestionSchema = listQuerySchema({
  band: z.coerce.number().min(1).max(9)
})

export const importQuestionsSchema = createBodySchema({
  forecastId: objectIdSchema,
  part: z.nativeEnum(PART_KIND),
  questionIds: z.array(objectIdSchema),
  forecastTopicId: objectIdSchema.optional()
})
