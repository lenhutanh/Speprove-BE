import type { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { LearningPathType } from './learning-path.model'
import type { PathState } from './learning-path.type'

export interface ILearningPathRepository extends IBaseRepository<LearningPathType> {
  /** Saves only when nobody saved the path since it was read. Returns false when someone did. */
  saveIfCurrent(id: string, revision: number, changes: Partial<PathState>): Promise<boolean>
}
