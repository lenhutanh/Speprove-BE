import { inject, singleton } from 'tsyringe'
import { AccountService } from '~/modules/account/public'
import { buildRedisKey } from '~/core/redis/redis-key.util'
import { CACHE_CONFIG, LOGIN_PROVIDER } from './auth.constants'
import { generateSecureToken } from './auth.util'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { GoogleCallbackType, GoogleMobileBodyType } from './auth.type'
import { AppError } from '~/core/errors/app.error'
import { ICacheService } from '~/core/cache/cache.service.interface'
import { UserInfoGoogleDto } from './google.type'
import { GoogleService } from './google.service'
import { AccountProviderService } from '~/modules/auth/social-identity/account-provider.service'
import { AuthService } from './auth.service'

type AuthMetadata = { ipAddress?: string; deviceInfo?: string }

@singleton()
export class AuthOAuthService {
  constructor(
    private readonly accountService: AccountService,
    private readonly authService: AuthService,
    @inject(TOKENS.ICacheService) private readonly cacheService: ICacheService,
    private readonly googleService: GoogleService,
    private readonly accountProviderService: AccountProviderService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async getGoogleLoginUrl() {
    const state = generateSecureToken()
    const cacheKey = buildRedisKey(CACHE_CONFIG.GOOGLE_OAUTH_STATE, state)
    await this.cacheService.set<string>(cacheKey, state, CACHE_CONFIG.GOOGLE_OAUTH_STATE.TTL)
    return this.googleService.generateAuthUrl(state)
  }

  public async handleGoogleCallback(data: GoogleCallbackType, metadata: AuthMetadata) {
    const cacheKey = buildRedisKey(CACHE_CONFIG.GOOGLE_OAUTH_STATE, data.state)
    const storedState = await this.cacheService.get<string>(cacheKey)

    if (!storedState) {
      throw new AppError(ERROR_CODES.OAUTH_STATE_INVALID, 'Invalid Google OAuth state')
    }

    await this.cacheService.delete(cacheKey)

    const userInfo = await this.googleService.getUserInfo(data.code)
    return await this.loginWithGoogle(userInfo, metadata)
  }

  public async loginWithGoogleMobile(data: GoogleMobileBodyType, metadata: AuthMetadata) {
    const userInfo = await this.googleService.verifyIdToken(data.idToken)
    return await this.loginWithGoogle(userInfo, metadata)
  }

  public async loginWithGoogle(userInfo: UserInfoGoogleDto, metadata: AuthMetadata) {
    if (!userInfo.emailVerified) {
      throw new AppError(ERROR_CODES.GOOGLE_EMAIL_NOT_VERIFIED, 'Google email is not verified')
    }

    let account = null

    try {
      const provider = await this.accountProviderService.findByProvider(userInfo.providerId, LOGIN_PROVIDER.GOOGLE)

      if (provider) {
        account = await this.accountService.getAuthAccountById(provider.accountId)
      } else {
        account = await this.transactionRunner.run(async () => {
          const existedAccount = await this.accountService.findByEmail(userInfo.email)
          if (existedAccount) {
            this.authService.ensureAccountCanAuthenticate(existedAccount)
          }
          const googleAccount =
            existedAccount ||
            (await this.accountService.create({
              email: userInfo.email,
              fullName: userInfo.fullName?.trim() || 'Learner'
            }))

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
      throw new AppError(ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT, 'Google account conflict')
    }

    account = await this.accountService.getAuthAccountById(account.id)
    return this.authService.issueAuthTokens(account, metadata)
  }

  private async recoverGoogleLoginFromDuplicate(userInfo: UserInfoGoogleDto) {
    const provider = await this.accountProviderService.findByProvider(userInfo.providerId, LOGIN_PROVIDER.GOOGLE)
    if (provider) {
      return await this.accountService.getAuthAccountById(provider.accountId)
    }

    const account = await this.accountService.findByEmail(userInfo.email)
    if (!account) return null
    this.authService.ensureAccountCanAuthenticate(account)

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

      return await this.accountService.getAuthAccountById(recoveredProvider.accountId)
    }
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: number }).code === 11000
  }
}
