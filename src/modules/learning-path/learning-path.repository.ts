import { UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import { BREAK_REMINDERS_MAX } from './learning-path.constants'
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

  public async findToRemind(hour: number, afterId: string | null, limit: number) {
    const filter = {
      'reminder.isOn': true,
      'reminder.hour': hour,
      'reminder.breakReminders': { $lt: BREAK_REMINDERS_MAX },
      ...(afterId && { _id: { $gt: afterId } })
    }
    const paths = await this.findMany(filter, { select: 'userId', sort: { _id: 1 }, limit })
    return paths.map(({ id, userId }) => ({ id, userId: String(userId) }))
  }
}
