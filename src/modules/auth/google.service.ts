import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { UserInfoGoogleDto } from './google.type'
import { OAuth2Client } from 'google-auth-library'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'

@singleton()
export class GoogleService {
  private readonly clientId: string
  private readonly clientSecret: string
  private readonly redirectUri: string
  private readonly oauth2Client: OAuth2Client

  constructor() {
    this.clientId = env.GOOGLE_CLIENT_ID
    this.clientSecret = env.GOOGLE_CLIENT_SECRET
    this.redirectUri = env.GOOGLE_REDIRECT_URI
    this.oauth2Client = new OAuth2Client(this.clientId, this.clientSecret, this.redirectUri)
  }

  public generateAuthUrl(state: string): { url: string } {
    const url = this.oauth2Client.generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      prompt: 'select_account',
      state
    })

    return { url }
  }

  public async getUserInfo(code: string): Promise<UserInfoGoogleDto> {
    const { tokens } = await this.oauth2Client.getToken(code)
    if (!tokens.id_token) {
      throw new AppError(ERROR_CODES.GOOGLE_TOKEN_INVALID, 'Missing Google id_token')
    }
    return await this.verifyIdToken(tokens.id_token)
  }

  private async verifyIdToken(idToken: string): Promise<UserInfoGoogleDto> {
    const ticket = await this.oauth2Client.verifyIdToken({
      idToken,
      audience: this.clientId
    })

    const payload = ticket.getPayload()

    if (!payload) {
      throw new AppError(ERROR_CODES.GOOGLE_TOKEN_INVALID, 'Invalid Google token payload')
    }

    if (!payload.email) {
      throw new AppError(ERROR_CODES.GOOGLE_TOKEN_INVALID, 'Google account does not have email')
    }

    return {
      providerId: payload.sub,
      email: payload.email,
      fullName: payload.name,
      emailVerified: payload.email_verified ?? false
    }
  }
}
