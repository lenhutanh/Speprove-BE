import { QueryFilter, UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import { MOCK_TEST_ALLOWED_FROM, MockTestStatus } from './mock-test.constants'
import { MockTest, MockTestType } from './mock-test.model'
import { IMockTestRepository } from './mock-test.repository.interface'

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
}
