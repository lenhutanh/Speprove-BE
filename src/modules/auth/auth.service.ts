import { ACCOUNT_STATUS, AccountService } from '~/modules/account/public'
import { buildRedisKey } from '~/core/redis/redis-key.util'
import { OtpService } from './otp.service'
import { registerOtpTemplate } from '~/modules/notification/templates/mail-templates'
import { CACHE_CONFIG, LOGIN_LOCKOUT, OTP_TYPE, SESSION_REVOKE_REASON } from './auth.constants'
import { generateOtp, generateSecureToken, getRemainingSeconds, normalizeEmail } from './auth.util'
import { inject, singleton } from 'tsyringe'
import { SessionService } from './session/session.service'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ITokenService } from '~/core/security/token.service.interface'
import { IPasswordHasher } from '~/core/security/password-hasher.service.interface'
import { TOKEN_TYPE, TokenPayload } from '~/core/security/token-payload.type'
import { TOKENS } from '~/core/di/di.constants'
import { LoginBodyType, RegisterBodyType, ResendOtpBodyType, VerifyBodyType } from './auth.type'
import { AppError } from '~/core/errors/app.error'
import { ICacheService } from '~/core/cache/cache.service.interface'
import { MailProducer } from '~/modules/notification/jobs/mail.producer'
import crypto from 'crypto'

type AuthMetadata = { ipAddress?: string; deviceInfo?: string }

@singleton()
export class AuthService {
  constructor(
    private readonly accountService: AccountService,
    private readonly otpService: OtpService,
    private readonly sessionService: SessionService,
    private readonly mailProducer: MailProducer,
    @inject(TOKENS.ITokenService) private readonly tokenService: ITokenService,
    @inject(TOKENS.IPasswordHasher) private readonly passwordHasher: IPasswordHasher,
    @inject(TOKENS.ICacheService) private readonly cacheService: ICacheService
  ) {}

  public async login(data: LoginBodyType, metadata: AuthMetadata) {
    const email = normalizeEmail(data.email)
    await this.ensureLoginNotLocked(email)

    const loginError = new AppError(ERROR_CODES.INVALID_CREDENTIALS, 'Invalid email or password')
    const account = await this.accountService.findAuthAccountByEmail(email)

    if (!account || !account.password) {
      await this.recordLoginFailure(email)
      throw loginError
    }

    const isMatch = await this.passwordHasher.compare(data.password, account.password)
    if (!isMatch) {
      await this.recordLoginFailure(email)
      throw loginError
    }

    await this.clearLoginFailures(email)
    return this.issueAuthTokens(account, metadata)
  }

  public async register(data: RegisterBodyType) {
    const email = normalizeEmail(data.email)
    const account = await this.accountService.findByEmail(email)
    if (account) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Account already exists')
    }

    await this.otpService.ensureNotInCooldown(email)

    const otp = generateOtp()
    const cooldownSeconds = await this.otpService.storeOtp(email, otp)

    const hashedPassword = await this.passwordHasher.hash(data.password)
    const tempData = { email, fullName: data.fullName, password: hashedPassword }
    await this.cacheService.set(buildRedisKey(CACHE_CONFIG.REGISTER, email), tempData, CACHE_CONFIG.REGISTER.TTL)

    const { subject, htmlContent } = registerOtpTemplate(otp)
    this.mailProducer.publishSendOtp({ to: email, subject, htmlContent })

    return { cooldownSeconds }
  }

  public async verifyRegister(data: VerifyBodyType) {
    const email = normalizeEmail(data.email)
    const existedAccount = await this.accountService.findByEmail(email)
    if (existedAccount) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Your account is already verified!')
    }

    const cacheKey = buildRedisKey(CACHE_CONFIG.REGISTER, email)
    const tempUserData = await this.cacheService.get<{ email: string; fullName: string; password: string }>(cacheKey)
    if (!tempUserData) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Registration request expired or not found')
    }

    const isOtpValid = await this.otpService.verifyOtp(email, data.otp)
    if (!isOtpValid) {
      throw new AppError(ERROR_CODES.OTP_INVALID, 'OTP is invalid or has expired')
    }

    try {
      await this.accountService.create(tempUserData)
      await Promise.all([this.cacheService.delete(cacheKey), this.otpService.deleteOtp(email)])
    } catch {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'Failed to create account, please try again later')
    }
  }

  public async resendOtp(data: ResendOtpBodyType) {
    const email = normalizeEmail(data.email)

    if (data.type === OTP_TYPE.REGISTER) {
      const existedAccount = await this.accountService.findByEmail(email)
      if (existedAccount) {
        throw new AppError(ERROR_CODES.CONFLICT, 'Your account is already verified!')
      }

      const pending = await this.cacheService.get(buildRedisKey(CACHE_CONFIG.REGISTER, email))
      if (!pending) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Registration request expired or not found')
      }
    } else {
      const account = await this.accountService.findByEmail(email)
      if (!account) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
      }
    }

    await this.otpService.ensureNotInCooldown(email)

    const otp = generateOtp()
    const cooldownSeconds = await this.otpService.storeOtp(email, otp)

    const { subject, htmlContent } = registerOtpTemplate(otp)
    this.mailProducer.publishSendOtp({ to: email, subject, htmlContent })

    return { cooldownSeconds }
  }

  public async refreshToken(token: string | undefined, metadata: AuthMetadata) {
    if (!token) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Refresh token not found')
    }

    const decoded = this.tokenService.verifyRefreshToken(token) as TokenPayload
    const account = await this.accountService.findAuthAccountByEmail(decoded.email)
    if (!account) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'User not found')
    }

    this.ensureAccountCanAuthenticate(account)

    const group = account.groupId as any
    const permissions = group?.permissionIds?.map((p: any) => p.code) || []
    const currentSession = decoded.sid
      ? await this.sessionService.findByUserIdAndSid(account.id, decoded.sid)
      : await this.sessionService.findByUserId(account.id)

    if (!currentSession) {
      return await this.handleRefreshRotationFailure(decoded)
    }

    if (currentSession.revokedAt || new Date(currentSession.expiresAt).getTime() <= Date.now()) {
      return await this.handleRefreshRotationFailure(decoded)
    }

    const refreshTokenExpiresAt = currentSession.expiresAt
    const sessionId = decoded.sid || crypto.randomUUID()
    const refreshTokenId = crypto.randomUUID()

    const payload = {
      id: account.id,
      email: account.email,
      permissions,
      isSuperAdmin: !!account.isSuperAdmin,
      sid: sessionId
    }

    const newRefreshToken = this.tokenService.generateRefreshToken({
      ...payload,
      jti: refreshTokenId,
      type: TOKEN_TYPE.REFRESH
    })

    const rotatedSession = await this.sessionService.rotateRefreshToken(
      account.id,
      token,
      { sid: decoded.sid, refreshTokenId: decoded.jti },
      newRefreshToken,
      { sid: sessionId, refreshTokenId },
      refreshTokenExpiresAt,
      metadata
    )

    if (!rotatedSession) {
      await this.handleRefreshRotationFailure(decoded)
    }

    return {
      accessToken: this.tokenService.generateAccessToken({ ...payload, type: TOKEN_TYPE.ACCESS }),
      refreshToken: newRefreshToken,
      refreshTokenExpiresAt
    }
  }

  public async logout(userId?: string, sid?: string, refreshToken?: string): Promise<void> {
    if (userId) {
      if (sid) {
        await this.sessionService.revokeByUserIdAndSid(userId, sid, SESSION_REVOKE_REASON.LOGOUT)
        return
      }
      await this.sessionService.revokeByUserId(userId, SESSION_REVOKE_REASON.LOGOUT)
      return
    }

    if (!refreshToken) return

    try {
      const decoded = this.tokenService.verifyRefreshToken(refreshToken) as TokenPayload
      if (decoded.sid) {
        await this.sessionService.revokeByUserIdAndSid(decoded.id, decoded.sid, SESSION_REVOKE_REASON.LOGOUT)
        return
      }
      await this.sessionService.revokeByUserId(decoded.id, SESSION_REVOKE_REASON.LOGOUT)
    } catch {
      return
    }
  }

  public async generateSocketTicket(userId: string) {
    const ticket = generateSecureToken()
    await this.cacheService.set(
      buildRedisKey(CACHE_CONFIG.SOCKET_TICKET, ticket),
      userId,
      CACHE_CONFIG.SOCKET_TICKET.TTL
    )
    return { ticket }
  }

  public async issueAuthTokens(account: any, metadata: AuthMetadata) {
    this.ensureAccountCanAuthenticate(account)

    const group = account.groupId as any
    const permissions = group?.permissionIds?.map((p: any) => p.code) || []

    const sessionId = crypto.randomUUID()
    const refreshTokenId = crypto.randomUUID()

    const payload = {
      id: account.id,
      email: account.email,
      permissions,
      isSuperAdmin: !!account.isSuperAdmin,
      sid: sessionId
    }

    const refreshToken = this.tokenService.generateRefreshToken({
      ...payload,
      jti: refreshTokenId,
      type: TOKEN_TYPE.REFRESH
    })

    const session = await this.sessionService.createOrUpdate(
      account.id,
      refreshToken,
      { sid: sessionId, refreshTokenId },
      metadata
    )

    return {
      accessToken: this.tokenService.generateAccessToken({
        ...payload,
        type: TOKEN_TYPE.ACCESS
      }),
      refreshToken,
      refreshTokenExpiresAt: session.expiresAt
    }
  }

  public ensureAccountCanAuthenticate(account: { status: string; deletedAt?: Date | null }) {
    if (account.deletedAt || account.status === ACCOUNT_STATUS.LOCKED) {
      throw new AppError(ERROR_CODES.ACCOUNT_LOCKED, 'Your account is locked or deleted')
    }

    if (account.status !== ACCOUNT_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Your account is not active')
    }
  }

  private async ensureLoginNotLocked(email: string): Promise<void> {
    const lockKey = buildRedisKey(CACHE_CONFIG.LOGIN_LOCK, email)
    const lock = await this.cacheService.get<{ lockedUntil: number }>(lockKey)
    if (!lock) return

    const remainingSeconds = getRemainingSeconds(lock.lockedUntil)
    if (remainingSeconds > 0) {
      throw new AppError(
        ERROR_CODES.TOO_MANY_REQUESTS,
        `Too many failed login attempts. Please try again in ${remainingSeconds}s`
      )
    }
  }

  private async recordLoginFailure(email: string): Promise<void> {
    const failKey = buildRedisKey(CACHE_CONFIG.LOGIN_FAIL_COUNT, email)
    const count = await this.cacheService.incr(failKey)
    if (count === 1) {
      await this.cacheService.expire(failKey, CACHE_CONFIG.LOGIN_FAIL_COUNT.TTL)
    }

    if (count >= LOGIN_LOCKOUT.MAX_ATTEMPTS) {
      const lockKey = buildRedisKey(CACHE_CONFIG.LOGIN_LOCK, email)
      await Promise.all([
        this.cacheService.set(
          lockKey,
          { lockedUntil: Date.now() + LOGIN_LOCKOUT.LOCK_DURATION_SECONDS * 1000 },
          CACHE_CONFIG.LOGIN_LOCK.TTL
        ),
        this.cacheService.delete(failKey)
      ])
    }
  }

  private async clearLoginFailures(email: string): Promise<void> {
    await this.cacheService.delete(buildRedisKey(CACHE_CONFIG.LOGIN_FAIL_COUNT, email))
  }

  private async handleRefreshRotationFailure(decoded: TokenPayload): Promise<never> {
    const session = decoded.sid
      ? await this.sessionService.findByUserIdAndSid(decoded.id, decoded.sid)
      : await this.sessionService.findByUserId(decoded.id)

    if (!session) {
      const activeSession = await this.sessionService.findByUserId(decoded.id)
      if (activeSession) {
        throw new AppError(ERROR_CODES.SESSION_REPLACED, 'Your account has been logged in from another device.')
      }
      throw new AppError(ERROR_CODES.SESSION_EXPIRED, 'Your session has expired. Please log in again.')
    }

    if (session.revokedAt || new Date(session.expiresAt).getTime() <= Date.now()) {
      throw new AppError(ERROR_CODES.SESSION_EXPIRED, 'Your session has expired. Please log in again.')
    }

    if (decoded.sid) {
      await this.sessionService.revokeByUserIdAndSid(decoded.id, decoded.sid, SESSION_REVOKE_REASON.TOKEN_REUSE_DETECTED)
      throw new AppError(ERROR_CODES.TOKEN_REUSED, 'Refresh token reuse detected. Please log in again.')
    }

    throw new AppError(ERROR_CODES.SESSION_REPLACED, 'Your account has been logged in from another device.')
  }
}
