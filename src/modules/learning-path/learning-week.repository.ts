import { UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import type { ListRequest, Page } from '~/core/persistence/list'
import { WEEK_KIND, WeekKind } from './learning-path.constants'
import type { PathSession, WeekState } from './learning-path.type'
import { LEARNING_WEEK_LIST } from './learning-path.validation'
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

  public async listHistory(userId: string, query: ListRequest): Promise<Page<Entity<LearningWeekType>>> {
    const hasDoneTask = { sessions: { $elemMatch: { tasks: { $elemMatch: { doneAt: { $ne: null } } } } } }
    return await this.list(LEARNING_WEEK_LIST, query, { userId, $or: [{ kind: WEEK_KIND.PATH }, hasDoneTask] })
  }

  public async findDoneSessions(userId: string, limit: number, stepId?: string): Promise<PathSession[]> {
    if (limit === 0) return []
    const filter = { userId, kind: WEEK_KIND.PATH, sessions: { $elemMatch: { doneAt: { $ne: null } } } }
    const weeks = await this.findMany(filter, { sort: { startDate: -1 }, limit, select: 'sessions' })
    const done = weeks.flatMap((week) => week.sessions.filter((session) => session.doneAt !== null))
    const ofStep = stepId ? done.filter((session) => String(session.stepId ?? '') === stepId) : []
    if (ofStep.length >= limit) {
      return ofStep
        .sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || Number(a.doneAt) - Number(b.doneAt))
        .slice(-limit)
    }
    return done.sort((a, b) => Number(a.doneAt) - Number(b.doneAt)).slice(-limit)
  }

  public async save(userId: string, { kind, startDate, ...content }: WeekState): Promise<void> {
    const update = { $set: content } as UpdateQuery<LearningWeekType>
    await this.updateOne({ userId, startDate, kind }, update, { upsert: true })
  }
}
