import type { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { Entity } from '~/core/persistence/entity.util'
import type { ListRequest, Page } from '~/core/persistence/list'
import type { WeekKind } from './learning-path.constants'
import type { PathSession, WeekState } from './learning-path.type'
import type { LearningWeekType } from './learning-week.model'

export interface ILearningWeekRepository extends IBaseRepository<LearningWeekType> {
  findLatest(userId: string, kind: WeekKind, limit: number): Promise<Entity<LearningWeekType>[]>
  /** Newest first. A starter week in which nothing was done is left out: the real path took its place. */
  listHistory(userId: string, query: ListRequest): Promise<Page<Entity<LearningWeekType>>>
  /** The last finished sessions of the path (preferring the given stage), oldest first. */
  findDoneSessions(userId: string, limit: number, stepId?: string): Promise<PathSession[]>
  save(userId: string, week: WeekState): Promise<void>
}
