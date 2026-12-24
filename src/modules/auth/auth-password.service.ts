import { inject, singleton } from 'tsyringe'
import { AccountService } from '~/modules/account/public'
import { buildRedisKey } from '~/core/redis/redis-key.util'
import { OtpService } from './otp.service'
import { NotificationService } from '~/modules/notification/public'
import { CACHE_CONFIG, SESSION_REVOKE_REASON } from './auth.constants'
import { generateOtp, generateSecureToken, normalizeEmail } from './auth.util'
import { SessionService } from './session/session.service'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { IPasswordHasher } from '~/core/security/password-hasher.service.interface'
import { TOKENS } from '~/core/di/di.constants'
import {
  ChangePasswordBodyType,
  ResetPasswordBodyType,
  SetPasswordBodyType,
  SignedInUser,
  VerifyBodyType
} from './auth.type'
import { AppError } from '~/core/errors/app.error'
import { ICacheService } from '~/core/cache/cache.service.interface'

@singleton()
export class AuthPasswordService {
  constructor(
    private readonly accountService: AccountService,
    private readonly otpService: OtpService,
    private readonly sessionService: SessionService,
    private readonly notificationService: NotificationService,
    @inject(TOKENS.IPasswordHasher) private readonly passwordHasher: IPasswordHasher,
    @inject(TOKENS.ICacheService) private readonly cacheService: ICacheService
  ) {}

  public async forgotPassword(data: { email: string }) {
    const email = normalizeEmail(data.email)
    const account = await this.accountService.findByEmail(email)
    if (!account) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')

    await this.otpService.ensureNotInCooldown(email)

    const otp = generateOtp()
    const cooldownSeconds = await this.otpService.storeOtp(email, otp)

    await this.notificationService.sendOtp(email, otp)

    return { cooldownSeconds }
  }

  public async verifyForgotPassword(data: VerifyBodyType) {
    const email = normalizeEmail(data.email)
    const account = await this.accountService.findByEmail(email)
    if (!account) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')

    const isOtpValid = await this.otpService.verifyOtp(email, data.otp)
    if (!isOtpValid) {
      throw new AppError(ERROR_CODES.OTP_INVALID, 'OTP is invalid or has expired')
    }

    await this.otpService.deleteOtp(email)

    const resetToken = generateSecureToken()
    const cacheKey = buildRedisKey(CACHE_CONFIG.RESET_PASSWORD_TOKEN, resetToken)
    await this.cacheService.set<string>(cacheKey, email, CACHE_CONFIG.RESET_PASSWORD_TOKEN.TTL)
    return { resetToken }
  }

  public async resetPassword(data: ResetPasswordBodyType) {
    const cacheKey = buildRedisKey(CACHE_CONFIG.RESET_PASSWORD_TOKEN, data.resetToken)
    const email = await this.cacheService.get<string>(cacheKey)
    if (!email) throw new AppError(ERROR_CODES.BAD_REQUEST, 'Reset token is invalid or has expired')

    const account = await this.accountService.findByEmail(email)
    if (!account) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')

    const hashedPassword = await this.passwordHasher.hash(data.newPassword)
    await this.accountService.updatePassword(account.id, hashedPassword)
    await this.sessionService.revokeAndDisconnect(account.id, SESSION_REVOKE_REASON.PASSWORD_RESET)

    await this.cacheService.delete(cacheKey)
  }

  public async changePassword(userId: string, data: ChangePasswordBodyType) {
    const account = await this.accountService.getAuthAccountById(userId)

    if (!account.password) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'This account does not have a password. Please set a password first.')
    }

    await this.ensureCurrentPassword(account.password, data.currentPassword)

    const hashedPassword = await this.passwordHasher.hash(data.newPassword)
    await this.accountService.updatePassword(account.id, hashedPassword)
    await this.sessionService.revokeAndDisconnect(userId, SESSION_REVOKE_REASON.PASSWORD_CHANGED)
  }

  public async ensureCurrentPassword(passwordHash: string, currentPassword = ''): Promise<void> {
    if (!(await this.passwordHasher.compare(currentPassword, passwordHash))) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Current password is wrong')
    }
  }

  public async setPassword({ id, sid }: SignedInUser, data: SetPasswordBodyType) {
    const account = await this.accountService.getAuthAccountById(id)
    if (account.password) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Account already has password')
    }
    await this.sessionService.ensureRecentSignIn(id, sid)

    const hashedPassword = await this.passwordHasher.hash(data.password)
    await this.accountService.updatePassword(account.id, hashedPassword)
  }
}
