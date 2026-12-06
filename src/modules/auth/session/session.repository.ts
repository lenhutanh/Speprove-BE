import { BaseRepository } from '~/core/persistence/base.repository'
import { Session, SessionType } from './session.model'
import { ISessionRepository } from './session.repository.interface'
import { QueryFilter } from 'mongoose'
import { Entity } from '~/core/persistence/entity.util'

export class SessionRepository extends BaseRepository<SessionType> implements ISessionRepository {
  constructor() {
    super(Session)
  }
  public async upsertByUserId(userId: string, data: Partial<SessionType>): Promise<Entity<SessionType> | null> {
    return await this.updateOne({ userId }, { $set: data }, { upsert: true })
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

    return await this.updateOne(filter, { $set: data })
  }

  public async findOneByUserId(userId: string): Promise<Entity<SessionType> | null> {
    return await this.findOne({ userId })
  }

  public async findOneByUserIdAndSid(userId: string, sid: string): Promise<Entity<SessionType> | null> {
    return await this.findOne({ userId, sid })
  }

  public async revokeByUserId(userId: string, reason?: string): Promise<unknown> {
    return await this.updateOne({ userId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: reason } })
  }

  public async revokeByUserIdAndSid(userId: string, sid: string, reason?: string): Promise<unknown> {
    return await this.updateOne(
      { userId, sid, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: reason } }
    )
  }
}
