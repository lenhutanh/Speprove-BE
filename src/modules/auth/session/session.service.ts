import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITokenService } from '~/core/security/token.service.interface'
import { ISessionRepository } from './session.repository.interface'
import { env } from '~/config/env.config'
import { tokenLifeToMs } from '~/core/security/token-duration.util'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { SocketService } from '~/core/realtime/socket.service'
import { DeviceTokenService } from '~/modules/notification/public'
import { RECENT_SIGN_IN_MS, SOCKET_AUTH_EVENTS } from '../auth.constants'
import { SESSION_TOKENS } from '~/modules/auth/session/session.constants'
type RefreshSessionIdentifier = {
  sid: string
  refreshTokenId: string
}

type RefreshSessionMetadata = {
  ipAddress?: string
  deviceInfo?: string
}

@singleton()
export class SessionService {
  constructor(
    @inject(TOKENS.ITokenService) private readonly tokenService: ITokenService,
    @inject(SESSION_TOKENS.ISessionRepository) private readonly sessionRepository: ISessionRepository,
    private readonly socketService: SocketService,
    private readonly deviceTokenService: DeviceTokenService
  ) {}
  public async createOrUpdate(
    userId: string,
    refreshToken: string,
    sessionIdentifier: RefreshSessionIdentifier,
    metadata?: RefreshSessionMetadata
  ) {
    const expiresAt = new Date(Date.now() + tokenLifeToMs(env.REFRESH_TOKEN_LIFE, 'REFRESH_TOKEN_LIFE'))
    const hashedToken = this.tokenService.hashToken(refreshToken)
    const session = await this.sessionRepository.upsertByUserId(userId, {
      sid: sessionIdentifier.sid,
      token: hashedToken,
      refreshTokenId: sessionIdentifier.refreshTokenId,
      expiresAt,
      signedInAt: new Date(),
      lastUsedAt: new Date(),
      revokedAt: null,
      revokedReason: null,
      ipAddress: metadata?.ipAddress,
      deviceInfo: metadata?.deviceInfo
    })

    if (!session) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'Failed to create auth session')
    }

    await this.deviceTokenService.removeAll(userId)

    return session
  }

  public async rotateRefreshToken(
    userId: string,
    currentRefreshToken: string,
    currentSessionIdentifier: Partial<RefreshSessionIdentifier>,
    nextRefreshToken: string,
    nextSessionIdentifier: RefreshSessionIdentifier,
    expiresAt: Date,
    metadata?: RefreshSessionMetadata
  ) {
    const currentHashedToken = this.tokenService.hashToken(currentRefreshToken)
    const nextHashedToken = this.tokenService.hashToken(nextRefreshToken)

    return await this.sessionRepository.rotateRefreshToken(
      userId,
      currentHashedToken,
      {
        sid: nextSessionIdentifier.sid,
        token: nextHashedToken,
        refreshTokenId: nextSessionIdentifier.refreshTokenId,
        expiresAt,
        lastUsedAt: new Date(),
        revokedAt: null,
        revokedReason: null,
        ipAddress: metadata?.ipAddress,
        deviceInfo: metadata?.deviceInfo
      },
      currentSessionIdentifier
    )
  }

  public async findByUserId(userId: string) {
    return await this.sessionRepository.findOneByUserId(userId)
  }

  public async findByUserIdAndSid(userId: string, sid: string) {
    return await this.sessionRepository.findOneByUserIdAndSid(userId, sid)
  }

  /** Stands in for the password of an account that has none. */
  public async ensureRecentSignIn(userId: string, sid?: string): Promise<void> {
    const session = sid ? await this.findByUserIdAndSid(userId, sid) : null
    const signedInAt = session?.signedInAt?.getTime() ?? 0
    if (Date.now() - signedInAt > RECENT_SIGN_IN_MS) {
      throw new AppError(ERROR_CODES.RECENT_SIGN_IN_REQUIRED)
    }
  }

  public async revokeByUserId(userId: string, reason?: string) {
    const revoked = await this.sessionRepository.revokeByUserId(userId, reason)
    if (revoked) await this.deviceTokenService.removeAll(userId)
    return revoked
  }

  public async revokeByUserIdAndSid(userId: string, sid: string, reason?: string) {
    const revoked = await this.sessionRepository.revokeByUserIdAndSid(userId, sid, reason)
    if (revoked) await this.deviceTokenService.removeAll(userId)
    return revoked
  }

  public async revokeAndDisconnect(userId: string, reason: string) {
    await this.sessionRepository.revokeByUserId(userId, reason)
    await this.deviceTokenService.removeAll(userId)
    this.socketService.emitAndDisconnect(userId, SOCKET_AUTH_EVENTS.SESSION_REVOKED, { reason })
  }
}
