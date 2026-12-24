import { QueryFilter, Types, UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { countIf } from '~/core/persistence/aggregation.util'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import {
  MOCK_TEST_ALLOWED_FROM,
  MOCK_TEST_STATUS,
  MockTestStatus,
  OPEN_MOCK_TEST_STATUSES
} from './mock-test.constants'
import { MockTest, MockTestType } from './mock-test.model'
import { IMockTestRepository } from './mock-test.repository.interface'
import { MockTestResults } from './mock-test.type'

const hasStatus = (statuses: readonly MockTestStatus[]) => ({ $in: ['$status', statuses] })

@singleton()
export class MockTestRepository extends BaseRepository<MockTestType> implements IMockTestRepository {
  constructor() {
    super(MockTest)
  }

  public async transition(
    id: string,
    to: MockTestStatus,
    update: UpdateQuery<MockTestType> = {},
    where: QueryFilter<MockTestType> = {}
  ): Promise<Entity<MockTestType> | null> {
    const { $set, ...rest } = update
    return await this.updateOne(
      { ...where, _id: id, status: { $in: [...MOCK_TEST_ALLOWED_FROM[to]] } },
      { ...rest, $set: { ...$set, status: to } }
    )
  }

  public async countResults(forecastId: string, openBefore: Date): Promise<MockTestResults[]> {
    return await this.aggregate<MockTestResults>([
      { $match: { forecastId: new Types.ObjectId(forecastId) } },
      {
        $group: {
          _id: '$type',
          tests: { $sum: 1 },
          completed: countIf(hasStatus([MOCK_TEST_STATUS.COMPLETED])),
          abandoned: countIf({ $and: [hasStatus(OPEN_MOCK_TEST_STATUSES), { $lt: ['$createdAt', openBefore] }] }),
          failed: countIf(hasStatus([MOCK_TEST_STATUS.FAILED])),
          averageBand: { $avg: '$summary.overall' }
        }
      },
      { $project: { _id: 0, type: '$_id', tests: 1, completed: 1, abandoned: 1, failed: 1, averageBand: 1 } }
    ])
  }
}
