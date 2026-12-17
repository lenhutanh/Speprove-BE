import { QueryFilter, UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import { ATTEMPT_ALLOWED_FROM, AttemptStatus } from './attempt.constants'
import { Attempt, AttemptType } from './attempt.model'
import { IAttemptRepository } from './attempt.repository.interface'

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
}
