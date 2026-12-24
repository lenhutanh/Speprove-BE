import { Request, Response } from 'express'
import { env } from '~/config/env.config'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { injectable } from 'tsyringe'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { AuthService } from './auth.service'
import { AuthEmailService } from './auth-email.service'
import { AuthPasswordService } from './auth-password.service'
import { AuthOAuthService } from './auth-oauth.service'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { tokenLifeToMs } from '~/core/security/token-duration.util'

type AuthClientType = 'web' | 'mobile'
type AuthTokens = { accessToken: string; refreshToken: string; refreshTokenExpiresAt: Date }

@injectable()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authPasswordService: AuthPasswordService,
    private readonly authEmailService: AuthEmailService,
    private readonly authOAuthService: AuthOAuthService
  ) {}

  public async login(req: Request, res: Response) {
    const metadata = {
      ipAddress: req.ip,
      deviceInfo: req.headers['user-agent']
    }
    const result = await this.authService.login(req.validated.body, metadata)
    return this.respondWithAuthTokens(req, res, result, 'Login successfully.')
  }

  public async register(req: Request, res: Response) {
    const result = await this.authService.register(req.validated.body)
    return ResponseTransformer.success(res, result, 'OTP sent to your email.')
  }

  public async resendOtp(req: Request, res: Response) {
    const result = await this.authService.resendOtp(req.validated.body)
    return ResponseTransformer.success(res, result, 'OTP sent to your email.')
  }

  public async verifyRegister(req: Request, res: Response) {
    const metadata = {
      ipAddress: req.ip,
      deviceInfo: req.headers['user-agent']
    }
    const result = await this.authService.verifyRegister(req.validated.body, metadata)
    return this.respondWithAuthTokens(req, res, result, 'Create account successfully.')
  }

  public async logout(req: Request, res: Response) {
    await this.authService.logout(req.user?.id, req.user?.sid, this.getClientRefreshToken(req))

    if (this.getClientType(req) === 'web') {
      this.clearAuthCookies(res)
    }

    return ResponseTransformer.successNoData(res, 'Logout successfully.')
  }

  public async refreshToken(req: Request, res: Response) {
    try {
      const metadata = {
        ipAddress: req.ip,
        deviceInfo: req.headers['user-agent']
      }
      const result = await this.authService.refreshToken(this.getClientRefreshToken(req), metadata)
      return this.respondWithAuthTokens(req, res, result, 'Refresh token successfully')
    } catch (error) {
      if (this.getClientType(req) === 'web') {
        this.clearAuthCookies(res)
      }

      throw error
    }
  }

  public async forgotPassword(req: Request, res: Response) {
    const result = await this.authPasswordService.forgotPassword(req.validated.body)
    return ResponseTransformer.success(res, result, 'OTP sent to your email.')
  }

  private respondWithAuthTokens(req: Request, res: Response, tokens: AuthTokens, message: string) {
    if (this.getClientType(req) === 'mobile') {
      return ResponseTransformer.success(res, tokens, message)
    }

    this.setAuthCookies(res, tokens)
    return ResponseTransformer.successNoData(res, message)
  }

  private getClientType(req: Request): AuthClientType {
    return req.headers['x-client-type'] === 'mobile' ? 'mobile' : 'web'
  }

  private getClientRefreshToken(req: Request): string | undefined {
    if (this.getClientType(req) === 'mobile') {
      return req.body?.refreshToken
    }

    return req.cookies?.refreshToken
  }

  private setAuthCookies(res: Response, tokens: AuthTokens): void {
    const isProduction = env.NODE_ENV === 'production'
    res.cookie('accessToken', tokens.accessToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      maxAge: tokenLifeToMs(env.ACCESS_TOKEN_COOKIE_LIFE, 'ACCESS_TOKEN_COOKIE_LIFE')
    })

    res.cookie('refreshToken', tokens.refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      maxAge: Math.max(0, new Date(tokens.refreshTokenExpiresAt).getTime() - Date.now()),
      path: '/api/v1/auth'
    })
  }

  private clearAuthCookies(res: Response): void {
    const isProduction = env.NODE_ENV === 'production'

    res.clearCookie('accessToken', {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax'
    })

    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      path: '/api/v1/auth'
    })
  }

  public async verifyForgotPassword(req: Request, res: Response) {
    const result = await this.authPasswordService.verifyForgotPassword(req.validated.body)
    return ResponseTransformer.success(res, result, 'Verify forgot password successfully')
  }

  public async resetPassword(req: Request, res: Response) {
    await this.authPasswordService.resetPassword(req.validated.body)
    this.clearAuthCookies(res)
    return ResponseTransformer.successNoData(res, 'Reset password successfully')
  }

  public async googleLogin(_req: Request, res: Response) {
    const { url } = await this.authOAuthService.getGoogleLoginUrl()
    res.redirect(url)
  }

  public async googleCallback(req: Request, res: Response) {
    try {
      const metadata = {
        ipAddress: req.ip,
        deviceInfo: req.headers['user-agent']
      }

      const result = await this.authOAuthService.handleGoogleCallback(req.validated.query, metadata)

      this.setAuthCookies(res, result)

      return res.redirect(`${env.APP_URL}/auth/callback`)
    } catch (error) {
      const errorCode = error instanceof AppError ? error.code : ERROR_CODES.INTERNAL_SERVER_ERROR.code

      const params = new URLSearchParams({
        errorCode
      })

      return res.redirect(`${env.APP_URL}/auth/callback?${params.toString()}`)
    }
  }

  public async googleMobile(req: Request, res: Response) {
    const metadata = {
      ipAddress: req.ip,
      deviceInfo: req.headers['user-agent']
    }
    const result = await this.authOAuthService.loginWithGoogleMobile(req.validated.body, metadata)
    return ResponseTransformer.success(res, result, 'Login successfully.')
  }

  public async changePassword(req: AuthenticatedRequest, res: Response) {
    await this.authPasswordService.changePassword(req.user.id, req.validated.body)
    this.clearAuthCookies(res)
    return ResponseTransformer.successNoData(res, 'Change password successfully')
  }

  public async setPassword(req: AuthenticatedRequest, res: Response) {
    await this.authPasswordService.setPassword(req.user, req.validated.body)
    return ResponseTransformer.successNoData(res, 'Set password successfully')
  }

  public async changeEmail(req: AuthenticatedRequest, res: Response) {
    const result = await this.authEmailService.changeEmail(req.user, req.validated.body)
    return ResponseTransformer.success(res, result, 'OTP sent to your new email.')
  }

  public async verifyChangeEmail(req: AuthenticatedRequest, res: Response) {
    await this.authEmailService.verifyChangeEmail(req.user.id, req.validated.body)
    return ResponseTransformer.successNoData(res, 'Change email successfully')
  }

  public async generateSocketTicket(req: AuthenticatedRequest, res: Response) {
    const result = await this.authService.generateSocketTicket(req.user.id)
    return ResponseTransformer.success(res, result, 'Get socket ticket successfully')
  }
}
