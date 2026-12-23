import { UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import type { WeekKind } from './learning-path.constants'
import type { WeekState } from './learning-path.type'
import { LearningWeek, LearningWeekType } from './learning-week.model'
import type { ILearningWeekRepository } from './learning-week.repository.interface'

@singleton()
export class LearningWeekRepository extends BaseRepository<LearningWeekType> implements ILearningWeekRepository {
  constructor() {
    super(LearningWeek)
  }

  public async findLatest(userId: string, kind: WeekKind, limit: number): Promise<Entity<LearningWeekType>[]> {
    return await this.findMany({ userId, kind }, { sort: { startDate: -1 }, limit })
  }

  public async save(userId: string, { kind, startDate, ...content }: WeekState): Promise<void> {
    const update = { $set: content } as UpdateQuery<LearningWeekType>
    await this.updateOne({ userId, startDate, kind }, update, { upsert: true })
  }
}
