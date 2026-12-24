import { inject, singleton } from 'tsyringe'
import { ICacheService } from '~/core/cache/cache.service.interface'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { buildRedisKey } from '~/core/redis/redis-key.util'
import { AccountService } from '~/modules/account/public'
import { NotificationService } from '~/modules/notification/public'
import { AuthPasswordService } from './auth-password.service'
import { CACHE_CONFIG } from './auth.constants'
import { ChangeEmailBodyType, SignedInUser, VerifyChangeEmailBodyType } from './auth.type'
import { generateOtp } from './auth.util'
import { OtpService } from './otp.service'
import { SessionService } from './session/session.service'

@singleton()
export class AuthEmailService {
  constructor(
    private readonly accountService: AccountService,
    private readonly authPasswordService: AuthPasswordService,
    private readonly otpService: OtpService,
    private readonly sessionService: SessionService,
    private readonly notificationService: NotificationService,
    @inject(TOKENS.ICacheService) private readonly cacheService: ICacheService
  ) {}

  public async changeEmail({ id, sid }: SignedInUser, { email, currentPassword }: ChangeEmailBodyType) {
    const account = await this.accountService.getAuthAccountById(id)
    if (account.password) {
      await this.authPasswordService.ensureCurrentPassword(account.password, currentPassword)
    } else {
      await this.sessionService.ensureRecentSignIn(id, sid)
    }

    if (await this.accountService.findByEmail(email)) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'This email already has an account')
    }

    await this.otpService.ensureNotInCooldown(email)
    const otp = generateOtp()
    const cooldownSeconds = await this.otpService.storeOtp(email, otp)
    await this.cacheService.set(buildRedisKey(CACHE_CONFIG.CHANGE_EMAIL, id), email, CACHE_CONFIG.CHANGE_EMAIL.TTL)
    await this.notificationService.sendOtp(email, otp)

    return { cooldownSeconds }
  }

  /** Sessions stay valid: tokens are matched by the id of the account. */
  public async verifyChangeEmail(userId: string, { otp }: VerifyChangeEmailBodyType): Promise<void> {
    const cacheKey = buildRedisKey(CACHE_CONFIG.CHANGE_EMAIL, userId)
    const email = await this.cacheService.get<string>(cacheKey)
    if (!email || !(await this.otpService.verifyOtp(email, otp))) {
      throw new AppError(ERROR_CODES.OTP_INVALID, 'OTP is invalid or has expired')
    }

    await this.accountService.updateEmail(userId, email)
    await Promise.all([this.cacheService.delete(cacheKey), this.otpService.deleteOtp(email)])
  }
}
