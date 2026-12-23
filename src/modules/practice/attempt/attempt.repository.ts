import { QueryFilter, UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { countIf, vietnamDay } from '~/core/persistence/aggregation.util'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import { Period } from '~/core/utils/period.util'
import { ATTEMPT_ALLOWED_FROM, ATTEMPT_STATUS, AttemptStatus } from './attempt.constants'
import { Attempt, AttemptType } from './attempt.model'
import { IAttemptRepository } from './attempt.repository.interface'
import { DayAnswers, LearnerCounts } from './attempt.type'

const IS_PRACTICE = { $eq: [{ $ifNull: ['$mockTestId', null] }, null] }

@singleton()
export class AttemptRepository extends BaseRepository<AttemptType> implements IAttemptRepository {
  constructor() {
    super(Attempt)
  }

  public async transition(
    id: string,
    to: AttemptStatus,
    update: UpdateQuery<AttemptType> = {},
    where: QueryFilter<AttemptType> = {}
  ): Promise<Entity<AttemptType> | null> {
    const { $set, ...rest } = update
    return await this.updateOne(
      { ...where, _id: id, status: { $in: [...ATTEMPT_ALLOWED_FROM[to]] } },
      { ...rest, $set: { ...$set, status: to } }
    )
  }

  public async countLearners({ from, previousFrom, beforePreviousFrom }: Period): Promise<LearnerCounts> {
    const [row] = await this.aggregate<LearnerCounts>([
      { $match: { createdAt: { $gte: beforePreviousFrom } } },
      {
        $group: {
          _id: '$userId',
          current: { $max: { $gte: ['$createdAt', from] } },
          previous: { $max: { $and: [{ $gte: ['$createdAt', previousFrom] }, { $lt: ['$createdAt', from] }] } },
          beforePrevious: { $max: { $lt: ['$createdAt', previousFrom] } }
        }
      },
      {
        $group: {
          _id: null,
          current: countIf('$current'),
          previous: countIf('$previous'),
          beforePrevious: countIf('$beforePrevious'),
          returned: countIf({ $and: ['$previous', '$current'] }),
          previousReturned: countIf({ $and: ['$beforePrevious', '$previous'] })
        }
      },
      { $project: { _id: 0 } }
    ])
    return row ?? { current: 0, previous: 0, beforePrevious: 0, returned: 0, previousReturned: 0 }
  }

  public async countByDay(from: Date): Promise<DayAnswers[]> {
    return await this.aggregate<DayAnswers>([
      { $match: { createdAt: { $gte: from } } },
      {
        $group: {
          _id: vietnamDay('$createdAt'),
          practice: countIf(IS_PRACTICE),
          mock: countIf({ $not: [IS_PRACTICE] })
        }
      },
      { $project: { _id: 0, date: '$_id', practice: 1, mock: 1 } }
    ])
  }

  public async countFailed(from: Date): Promise<number> {
    return await this.count({ status: ATTEMPT_STATUS.FAILED, updatedAt: { $gte: from } })
  }
}
