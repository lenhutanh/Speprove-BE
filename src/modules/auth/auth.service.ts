import { StatusCodes } from 'http-status-codes'
import { AccountService } from '../account/account.service'
import { buildRedisKey } from '~/core/redis/redis-key.util'
import { OtpService } from './otp.service'
import { registerOtpTemplate } from '~/modules/notification/templates/mail-templates'
import { STATUS } from '~/core/persistence/status.constants'
import { LOGIN_PROVIDER } from './auth.constants'
import { generateOtp, generateSecureToken } from './auth.util'
import { inject, singleton } from 'tsyringe'
import { SessionService } from './session/session.service'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ITokenService } from '~/core/security/token.service.interface'
import { IPasswordHasher } from '~/core/security/password-hasher.service.interface'
import { TOKEN_TYPE, TokenPayload } from '~/core/security/token-payload.type'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import {
  ChangePasswordBodyType,
  GoogleCallbackType,
  LoginBodyType,
  RegisterBodyType,
  ResetPasswordBodyType,
  SetPasswordBodyType,
  VerifyBodyType
} from './auth.type'
import { AppError } from '~/core/errors/app.error'
import { ICacheService } from '~/core/cache/cache.service.interface'
import { CACHE_CONFIG } from './auth.constants'
import { MailProducer } from '~/modules/notification/jobs/mail.producer'
import { UserInfoGoogleDto } from './google.type'
import { GoogleService } from './google.service'
import { AccountProviderService } from '~/modules/auth/social-identity/account-provider.service'
import crypto from 'crypto'

@singleton()
export class AuthService {
  constructor(
    private readonly accountService: AccountService,
    private readonly otpService: OtpService,
    private readonly sessionService: SessionService,
    private readonly mailProducer: MailProducer,
    @inject(TOKENS.ITokenService) private readonly tokenService: ITokenService,
    @inject(TOKENS.IPasswordHasher) private readonly passwordHasher: IPasswordHasher,
    @inject(TOKENS.ICacheService) private readonly cacheService: ICacheService,
    private readonly googleService: GoogleService,
    private readonly accountProviderService: AccountProviderService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async login(data: LoginBodyType, metadata: { ipAddress?: string; deviceInfo?: string }) {
    const loginError = new AppError(
      'Invalid email or password',
      StatusCodes.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS
    )

    const account = await this.accountService.findByEmailForLogin(data.email)

    if (!account || !account.password) {
      throw loginError
    }

    const isMatch = await this.passwordHasher.compare(data.password, account.password)

    if (!isMatch) {
      throw loginError
    }

    return this.issueAuthTokens(account, metadata)
  }

  public async register(data: RegisterBodyType) {
    const account = await this.accountService.findByEmail(data.email)

    if (account) {
      throw new AppError('Account already exists', StatusCodes.CONFLICT)
    }

    const otp = generateOtp()
    await this.otpService.storeOtp(data.email, otp)

    const hashedPassword = await this.passwordHasher.hash(data.password)
    const tempData = { email: data.email, password: hashedPassword }

    await this.cacheService.set(buildRedisKey(CACHE_CONFIG.REGISTER, data.email), tempData, CACHE_CONFIG.REGISTER.TTL)

    const { subject, htmlContent } = registerOtpTemplate(otp)
    this.mailProducer.publishSendOtp({ to: data.email, subject, htmlContent })
  }

  public async verifyRegister(data: VerifyBodyType) {
    const existedAccount = await this.accountService.findByEmail(data.email)
    if (existedAccount) {
      throw new AppError('Your account is already verified!', StatusCodes.NOT_ACCEPTABLE)
    }

    const cacheKey = buildRedisKey(CACHE_CONFIG.REGISTER, data.email)
    const tempUserData = await this.cacheService.get(cacheKey)

    if (!tempUserData) {
      throw new AppError('Registration request expired or not found', StatusCodes.NOT_FOUND)
    }

    const isOtpValid = await this.otpService.verifyOtp(data.email, data.otp)
    if (!isOtpValid) {
      throw new AppError('OTP is invalid or has expired', StatusCodes.NOT_ACCEPTABLE)
    }

    try {
      await this.accountService.createUser(tempUserData)

      await Promise.all([this.cacheService.delete(cacheKey), this.otpService.deleteOtp(data.email)])
    } catch (error) {
      throw new AppError('Failed to create account, please try again later', StatusCodes.INTERNAL_SERVER_ERROR)
    }
  }

  async refreshToken(token: string | undefined, metadata: { ipAddress?: string; deviceInfo?: string }) {
    if (!token) {
      throw new AppError('Refresh token not found', StatusCodes.UNAUTHORIZED, ERROR_CODES.NOT_FOUND)
    }

    const decoded = this.tokenService.verifyRefreshToken(token) as TokenPayload

    const account = await this.accountService.findByEmailForToken(decoded.email)

    if (!account) {
      throw new AppError('User not found', StatusCodes.NOT_FOUND)
    }

    this.ensureAccountCanAuthenticate(account)

    const group = account.groupId as any
    const permissions = group?.permissionIds?.map((p: any) => p.pCode) || []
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
      {
        sid: decoded.sid,
        refreshTokenId: decoded.jti
      },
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
        await this.sessionService.revokeByUserIdAndSid(userId, sid, 'LOGOUT')
        return
      }

      await this.sessionService.revokeByUserId(userId, 'LOGOUT')
      return
    }

    if (!refreshToken) return

    try {
      const decoded = this.tokenService.verifyRefreshToken(refreshToken) as TokenPayload
      if (decoded.sid) {
        await this.sessionService.revokeByUserIdAndSid(decoded.id, decoded.sid, 'LOGOUT')
        return
      }

      await this.sessionService.revokeByUserId(decoded.id, 'LOGOUT')
    } catch {
      return
    }
  }

  public async forgotPassword(data: { email: string }): Promise<void> {
    const account = await this.accountService.findByEmail(data.email)
    if (!account) throw new AppError('Account not found', StatusCodes.NOT_FOUND)

    const otp = generateOtp()
    await this.otpService.storeOtp(data.email, otp)

    const { subject, htmlContent } = registerOtpTemplate(otp)
    this.mailProducer.publishSendOtp({ to: data.email, subject, htmlContent })
  }

  public async verifyForgotPassword(data: VerifyBodyType) {
    const account = await this.accountService.findByEmail(data.email)

    if (!account) throw new AppError('Account not found', StatusCodes.NOT_FOUND)

    const isOtpValid = await this.otpService.verifyOtp(data.email, data.otp)
    if (!isOtpValid) {
      throw new AppError('OTP is invalid or has expired', StatusCodes.NOT_ACCEPTABLE)
    }

    await this.otpService.deleteOtp(data.email)

    const resetToken = generateSecureToken()
    const cacheKey = buildRedisKey(CACHE_CONFIG.RESET_PASSWORD_TOKEN, resetToken)
    await this.cacheService.set<string>(cacheKey, data.email, CACHE_CONFIG.RESET_PASSWORD_TOKEN.TTL)
    return { resetToken }
  }

  public async resetPassword(data: ResetPasswordBodyType) {
    const cacheKey = buildRedisKey(CACHE_CONFIG.RESET_PASSWORD_TOKEN, data.resetToken)
    const email = await this.cacheService.get<string>(cacheKey)
    if (!email) throw new AppError('Reset token is invalid or has expired', StatusCodes.BAD_REQUEST)

    const account = await this.accountService.findByEmail(email)
    if (!account) throw new AppError('Account not found', StatusCodes.NOT_FOUND)

    const hashedPassword = await this.passwordHasher.hash(data.newPassword)
    await this.accountService.updatePassword(email, hashedPassword)
    await this.sessionService.revokeByUserId(account.id, 'PASSWORD_RESET')

    await this.cacheService.delete(cacheKey)
  }

  public async getGoogleLoginUrl() {
    const state = generateSecureToken()
    const cacheKey = buildRedisKey(CACHE_CONFIG.GOOGLE_OAUTH_STATE, state)
    await this.cacheService.set<string>(cacheKey, state, CACHE_CONFIG.GOOGLE_OAUTH_STATE.TTL)
    return this.googleService.generateAuthUrl(state)
  }

  public async handleGoogleCallback(data: GoogleCallbackType, metadata: { ipAddress?: string; deviceInfo?: string }) {
    const cacheKey = buildRedisKey(CACHE_CONFIG.GOOGLE_OAUTH_STATE, data.state)

    const storedState = await this.cacheService.get<string>(cacheKey)

    if (!storedState) {
      throw new AppError('Invalid Google OAuth state', StatusCodes.UNAUTHORIZED, ERROR_CODES.OAUTH_STATE_INVALID)
    }

    await this.cacheService.delete(cacheKey)

    const userInfo = await this.googleService.getUserInfo(data.code)
    return await this.loginWithGoogle(userInfo, metadata)
  }

  public async loginWithGoogle(userInfo: UserInfoGoogleDto, metadata: { ipAddress?: string; deviceInfo?: string }) {
    if (!userInfo.emailVerified) {
      throw new AppError(
        'Google email is not verified',
        StatusCodes.UNAUTHORIZED,
        ERROR_CODES.GOOGLE_EMAIL_NOT_VERIFIED
      )
    }

    let account = null

    try {
      const provider = await this.accountProviderService.findByProvider(userInfo.providerId, LOGIN_PROVIDER.GOOGLE)

      if (provider) {
        account = await this.accountService.getById(provider.accountId.toString())
      } else {
        account = await this.transactionRunner.run(async () => {
          const existedAccount = await this.accountService.findByEmail(userInfo.email)
          if (existedAccount) {
            this.ensureAccountCanAuthenticate(existedAccount)
          }
          const googleAccount = existedAccount || (await this.accountService.createUser(userInfo))

          await this.accountProviderService.create({
            accountId: googleAccount.id,
            provider: LOGIN_PROVIDER.GOOGLE,
            providerId: userInfo.providerId,
            email: userInfo.email
          })

          return googleAccount
        })
      }
    } catch (error) {
      if (!this.isDuplicateKeyError(error)) {
        throw error
      }

      account = await this.recoverGoogleLoginFromDuplicate(userInfo)
    }

    if (!account) {
      throw new AppError('Google account conflict', StatusCodes.CONFLICT, ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT)
    }

    account = await this.accountService.getById(account.id)

    return this.issueAuthTokens(account, metadata)
  }

  private async recoverGoogleLoginFromDuplicate(userInfo: UserInfoGoogleDto) {
    const provider = await this.accountProviderService.findByProvider(userInfo.providerId, LOGIN_PROVIDER.GOOGLE)

    if (provider) {
      return await this.accountService.getById(provider.accountId.toString())
    }

    const account = await this.accountService.findByEmail(userInfo.email)
    if (!account) return null
    this.ensureAccountCanAuthenticate(account)

    try {
      await this.accountProviderService.create({
        accountId: account.id,
        provider: LOGIN_PROVIDER.GOOGLE,
        providerId: userInfo.providerId,
        email: userInfo.email
      })

      return account
    } catch (error) {
      if (!this.isDuplicateKeyError(error)) {
        throw error
      }

      const recoveredProvider = await this.accountProviderService.findByProvider(
        userInfo.providerId,
        LOGIN_PROVIDER.GOOGLE
      )
      if (!recoveredProvider) return null

      return await this.accountService.getById(recoveredProvider.accountId.toString())
    }
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: number }).code === 11000
  }

  public async changePassword(userId: string, data: ChangePasswordBodyType) {
    const account = await this.accountService.getById(userId)

    if (!account.password)
      throw new AppError('This account does not have a password. Please set a password first.', StatusCodes.BAD_REQUEST)

    const isCurrentPasswordValid = await this.passwordHasher.compare(data.currentPassword, account.password)

    if (!isCurrentPasswordValid) throw new AppError('Current password is wrong', StatusCodes.BAD_REQUEST)

    const hashedPassword = await this.passwordHasher.hash(data.newPassword)
    await this.accountService.updatePassword(account.email, hashedPassword)
    await this.sessionService.revokeByUserId(userId, 'PASSWORD_CHANGED')
  }

  private async handleRefreshRotationFailure(decoded: TokenPayload): Promise<never> {
    const session = decoded.sid
      ? await this.sessionService.findByUserIdAndSid(decoded.id, decoded.sid)
      : await this.sessionService.findByUserId(decoded.id)

    if (!session) {
      const activeSession = await this.sessionService.findByUserId(decoded.id)
      if (activeSession) {
        throw new AppError(
          'Your account has been logged in from another device.',
          StatusCodes.UNAUTHORIZED,
          ERROR_CODES.SESSION_REPLACED
        )
      }

      throw new AppError(
        'Your session has expired. Please log in again.',
        StatusCodes.UNAUTHORIZED,
        ERROR_CODES.SESSION_EXPIRED
      )
    }

    if (session.revokedAt || new Date(session.expiresAt).getTime() <= Date.now()) {
      throw new AppError(
        'Your session has expired. Please log in again.',
        StatusCodes.UNAUTHORIZED,
        ERROR_CODES.SESSION_EXPIRED
      )
    }

    if (decoded.sid) {
      await this.sessionService.revokeByUserIdAndSid(decoded.id, decoded.sid, 'TOKEN_REUSE_DETECTED')
      throw new AppError(
        'Refresh token reuse detected. Please log in again.',
        StatusCodes.UNAUTHORIZED,
        ERROR_CODES.TOKEN_REUSED
      )
    }

    throw new AppError(
      'Your account has been logged in from another device.',
      StatusCodes.UNAUTHORIZED,
      ERROR_CODES.SESSION_REPLACED
    )
  }

  private async issueAuthTokens(account: any, metadata: { ipAddress?: string; deviceInfo?: string }) {
    this.ensureAccountCanAuthenticate(account)

    const group = account.groupId as any
    const permissions = group?.permissionIds?.map((p: any) => p.pCode) || []

    const sessionId = crypto.randomUUID()
    const refreshTokenId = crypto.randomUUID()

    const payload = {
      id: account.id,
      email: account.email,
      permissions,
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

  private ensureAccountCanAuthenticate(account: { status: number }) {
    if (account.status === STATUS.PENDING) {
      throw new AppError(
        'Your account has not been verified. Please check your email.',
        StatusCodes.FORBIDDEN,
        ERROR_CODES.ACCOUNT_NOT_VERIFIED
      )
    }

    if (account.status === STATUS.LOCKED || account.status === STATUS.DELETED) {
      throw new AppError('Your account is locked or deleted', StatusCodes.FORBIDDEN, ERROR_CODES.ACCOUNT_LOCKED)
    }

    if (account.status !== STATUS.ACTIVE) {
      throw new AppError('Your account is not active', StatusCodes.FORBIDDEN, ERROR_CODES.FORBIDDEN)
    }
  }

  public async setPassword(userId: string, data: SetPasswordBodyType) {
    const account = await this.accountService.getById(userId)
    if (account.password) throw new AppError('Account already has password')

    const hashedPassword = await this.passwordHasher.hash(data.password)

    await this.accountService.updatePassword(account.email, hashedPassword)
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
}
