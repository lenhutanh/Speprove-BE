import { UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import { LearningPath, LearningPathType } from './learning-path.model'
import type { ILearningPathRepository } from './learning-path.repository.interface'
import type { PathState } from './learning-path.type'

@singleton()
export class LearningPathRepository extends BaseRepository<LearningPathType> implements ILearningPathRepository {
  constructor() {
    super(LearningPath)
  }

  public async saveIfCurrent(id: string, revision: number, changes: Partial<PathState>): Promise<boolean> {
    const update = { $set: changes, $inc: { revision: 1 } } as UpdateQuery<LearningPathType>
    return (await this.updateOne({ _id: id, revision }, update)) !== null
  }
}
