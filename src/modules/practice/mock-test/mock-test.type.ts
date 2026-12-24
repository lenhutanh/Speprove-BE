import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { MockTestKind } from './mock-test.constants'
import { createMockTestSchema, MOCK_TEST_LIST, saveMockTestNoteSchema } from './mock-test.validation'

export type CreateMockTestBodyType = z.infer<typeof createMockTestSchema>['body']

export type SaveMockTestNoteBodyType = z.infer<typeof saveMockTestNoteSchema>['body']

export type MockTestQueryType = ListQuery<typeof MOCK_TEST_LIST>

export type MockTestResults = {
  type: MockTestKind
  tests: number
  completed: number
  abandoned: number
  failed: number
  /** Over the completed tests that have a band; null when there is none */
  averageBand: number | null
}
