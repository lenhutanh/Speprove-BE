import { UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import type { WeekKind } from './learning-path.constants'
import type { PathSession, WeekState } from './learning-path.type'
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

  public async findDoneSessions(userId: string, limit: number): Promise<PathSession[]> {
    if (limit === 0) return []
    const filter = { userId, sessions: { $elemMatch: { doneAt: { $ne: null } } } }
    const weeks = await this.findMany(filter, { sort: { startDate: -1 }, limit, select: 'sessions' })
    return weeks
      .flatMap((week) => week.sessions.filter((session) => session.doneAt !== null))
      .sort((a, b) => Number(a.doneAt) - Number(b.doneAt))
      .slice(-limit)
  }

  public async save(userId: string, { kind, startDate, ...content }: WeekState): Promise<void> {
    const update = { $set: content } as UpdateQuery<LearningWeekType>
    await this.updateOne({ userId, startDate, kind }, update, { upsert: true })
  }
}
