import { BaseRepository } from '~/core/persistence/base.repository'
import { Session, SessionType } from './session.model'
import { ISessionRepository } from './session.repository.interface'
import { QueryFilter } from 'mongoose'
import { Entity, toEntity } from '~/core/persistence/entity.util'

export class SessionRepository extends BaseRepository<SessionType> implements ISessionRepository {
  constructor() {
    super(Session)
  }
  public async upsertByUserId(userId: string, data: Partial<SessionType>): Promise<Entity<SessionType> | null> {
    const session = await this.model
      .findOneAndUpdate(
        { userId },
        { $set: data },
        {
          upsert: true,
          returnDocument: 'after',
          lean: true
        }
      )
      .exec()
    return session === null ? null : toEntity(session)
  }

  public async rotateRefreshToken(
    userId: string,
    currentHashedToken: string,
    data: Partial<SessionType>,
    sessionIdentifier?: { sid?: string; refreshTokenId?: string }
  ): Promise<Entity<SessionType> | null> {
    const filter: QueryFilter<SessionType> & { sid?: string; refreshTokenId?: string } = {
      userId,
      token: currentHashedToken,
      expiresAt: { $gt: new Date() },
      revokedAt: null
    }

    if (sessionIdentifier?.sid) {
      filter.sid = sessionIdentifier.sid
    }

    if (sessionIdentifier?.refreshTokenId) {
      filter.refreshTokenId = sessionIdentifier.refreshTokenId
    }

    const session = await this.model
      .findOneAndUpdate(
        filter,
        { $set: data },
        {
          returnDocument: 'after',
          lean: true
        }
      )
      .exec()
    return session === null ? null : toEntity(session)
  }

  public async findOneByUserId(userId: string): Promise<Entity<SessionType> | null> {
    return await this.findOne({ userId })
  }

  public async findOneByUserIdAndSid(userId: string, sid: string): Promise<Entity<SessionType> | null> {
    return await this.findOne({ userId, sid })
  }

  public async revokeByUserId(userId: string, reason?: string): Promise<unknown> {
    return await this.model
      .updateOne(
        { userId, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            revokedReason: reason
          }
        }
      )
      .exec()
  }

  public async revokeByUserIdAndSid(userId: string, sid: string, reason?: string): Promise<unknown> {
    return await this.model
      .updateOne(
        { userId, sid, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            revokedReason: reason
          }
        }
      )
      .exec()
  }
}
