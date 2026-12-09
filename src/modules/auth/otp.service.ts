import { buildRedisKey } from '~/core/redis/redis-key.util'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ICacheService } from '~/core/cache/cache.service.interface'
import { CACHE_CONFIG, OTP_POLICY } from './auth.constants'
import { getRemainingSeconds, normalizeEmail } from './auth.util'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'

@singleton()
export class OtpService {
  constructor(@inject(TOKENS.ICacheService) private readonly cacheService: ICacheService) {}

  public async ensureNotInCooldown(email: string): Promise<void> {
    const normalized = normalizeEmail(email)
    const cooldownKey = buildRedisKey(CACHE_CONFIG.OTP_COOLDOWN, normalized)
    const cached = await this.cacheService.get<{ expiresAt: number }>(cooldownKey)
    if (!cached) return

    const remainingSeconds = getRemainingSeconds(cached.expiresAt)
    if (remainingSeconds > 0) {
      throw new AppError(
        ERROR_CODES.TOO_MANY_REQUESTS,
        `Please wait ${remainingSeconds}s before requesting another OTP`
      )
    }
  }

  public async storeOtp(email: string, otp: string): Promise<number> {
    const normalized = normalizeEmail(email)
    const key = buildRedisKey(CACHE_CONFIG.VERIFY, normalized)
    const attemptsKey = buildRedisKey(CACHE_CONFIG.VERIFY_ATTEMPTS, normalized)
    const cooldownKey = buildRedisKey(CACHE_CONFIG.OTP_COOLDOWN, normalized)
    const cooldownSeconds = OTP_POLICY.COOLDOWN_SECONDS

    await Promise.all([
      this.cacheService.set(key, otp, CACHE_CONFIG.VERIFY.TTL),
      this.cacheService.delete(attemptsKey),
      this.cacheService.set(cooldownKey, { expiresAt: Date.now() + cooldownSeconds * 1000 }, cooldownSeconds)
    ])

    return cooldownSeconds
  }

  public async verifyOtp(email: string, otp: string): Promise<boolean> {
    const normalized = normalizeEmail(email)
    const key = buildRedisKey(CACHE_CONFIG.VERIFY, normalized)
    const cachedOtp = await this.cacheService.get<string>(key)

    if (!cachedOtp) return false

    if (cachedOtp !== otp) {
      const attemptsKey = buildRedisKey(CACHE_CONFIG.VERIFY_ATTEMPTS, normalized)
      const attempts = await this.cacheService.incr(attemptsKey)
      if (attempts === 1) {
        await this.cacheService.expire(attemptsKey, CACHE_CONFIG.VERIFY_ATTEMPTS.TTL)
      }
      if (attempts >= OTP_POLICY.MAX_ATTEMPTS) {
        await this.deleteOtp(normalized)
      }
      return false
    }

    return true
  }

  public async deleteOtp(email: string): Promise<void> {
    const normalized = normalizeEmail(email)
    await Promise.all([
      this.cacheService.delete(buildRedisKey(CACHE_CONFIG.VERIFY, normalized)),
      this.cacheService.delete(buildRedisKey(CACHE_CONFIG.VERIFY_ATTEMPTS, normalized))
    ])
  }
}
