import type { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { LearningPathType } from './learning-path.model'
import type { PathState } from './learning-path.type'

export interface ILearningPathRepository extends IBaseRepository<LearningPathType> {
  /** Saves only when nobody saved the path since it was read. Returns false when someone did. */
  saveIfCurrent(id: string, revision: number, changes: Partial<PathState>): Promise<boolean>
  /** The learners who want a reminder at this hour and can still get one, in the order of their id. */
  findToRemind(hour: number, afterId: string | null, limit: number): Promise<{ id: string; userId: string }[]>
}
