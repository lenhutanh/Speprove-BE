import type { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { Entity } from '~/core/persistence/entity.util'
import type { WeekKind } from './learning-path.constants'
import type { WeekState } from './learning-path.type'
import type { LearningWeekType } from './learning-week.model'

export interface ILearningWeekRepository extends IBaseRepository<LearningWeekType> {
  findLatest(userId: string, kind: WeekKind, limit: number): Promise<Entity<LearningWeekType>[]>
  save(userId: string, week: WeekState): Promise<void>
}
