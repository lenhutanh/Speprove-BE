import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { createMockTestSchema, MOCK_TEST_LIST } from './mock-test.validation'

export type CreateMockTestBodyType = z.infer<typeof createMockTestSchema>['body']

export type MockTestQueryType = ListQuery<typeof MOCK_TEST_LIST>
