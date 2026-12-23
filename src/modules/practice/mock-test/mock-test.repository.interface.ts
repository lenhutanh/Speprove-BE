import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { Entity } from '~/core/persistence/entity.util'
import type { MockTestStatus } from './mock-test.constants'
import type { MockTestType } from './mock-test.model'
import type { MockTestResults } from './mock-test.type'

export interface IMockTestRepository extends IBaseRepository<MockTestType> {
  transition(
    id: string,
    to: MockTestStatus,
    update?: Parameters<IBaseRepository<MockTestType>['updateOne']>[1],
    where?: Parameters<IBaseRepository<MockTestType>['updateOne']>[0]
  ): Promise<Entity<MockTestType> | null>
  countResults(forecastId: string, openBefore: Date): Promise<MockTestResults[]>
}
