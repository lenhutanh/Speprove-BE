import z from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { MOCK_TEST_NOTE_MAX, MOCK_TEST_TYPE } from './mock-test.constants'
import { objectIdSchema } from '~/core/utils/validators.util'

export const createMockTestSchema = createBodySchema({
  voiceId: objectIdSchema.optional(),
  type: z.nativeEnum(MOCK_TEST_TYPE)
})

export const saveMockTestNoteSchema = updateBodySchema({
  questionId: objectIdSchema,
  note: z.string().max(MOCK_TEST_NOTE_MAX)
})

export const MOCK_TEST_LIST = defineList({
  pagination: 'offset',
  filters: { forecastId: objectIdSchema.optional() },
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const mockTestQuerySchema = MOCK_TEST_LIST.requestSchema
