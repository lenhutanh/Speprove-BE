import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { SessionType } from './session.model'
import { Entity } from '~/core/persistence/entity.util'

export interface ISessionRepository extends IBaseRepository<SessionType> {
  upsertByUserId(userId: string, data: Partial<SessionType>): Promise<Entity<SessionType> | null>
  rotateRefreshToken(
    userId: string,
    currentHashedToken: string,
    data: Partial<SessionType>,
    sessionIdentifier?: { sid?: string; refreshTokenId?: string }
  ): Promise<Entity<SessionType> | null>
  findOneByUserId(userId: string): Promise<Entity<SessionType> | null>
  findOneByUserIdAndSid(userId: string, sid: string): Promise<Entity<SessionType> | null>
  revokeByUserId(userId: string, reason?: string): Promise<unknown>
  revokeByUserIdAndSid(userId: string, sid: string, reason?: string): Promise<unknown>
}
