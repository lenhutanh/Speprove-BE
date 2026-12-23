import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { Entity } from '~/core/persistence/entity.util'
import { Period } from '~/core/utils/period.util'
import type { AttemptStatus } from './attempt.constants'
import type { AttemptType } from './attempt.model'
import { DayAnswers, LearnerCounts } from './attempt.type'

export interface IAttemptRepository extends IBaseRepository<AttemptType> {
  transition(
    id: string,
    to: AttemptStatus,
    update?: Parameters<IBaseRepository<AttemptType>['updateOne']>[1],
    where?: Parameters<IBaseRepository<AttemptType>['updateOne']>[0]
  ): Promise<Entity<AttemptType> | null>
  countLearners(period: Period): Promise<LearnerCounts>
  countByDay(from: Date): Promise<DayAnswers[]>
  countFailed(from: Date): Promise<number>
}
