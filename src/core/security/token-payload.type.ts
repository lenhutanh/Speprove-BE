import jwt from 'jsonwebtoken'

export const TOKEN_TYPE = {
  ACCESS: 1,
  REFRESH: 2
} as const

export type TokenType = (typeof TOKEN_TYPE)[keyof typeof TOKEN_TYPE]

export type Actor = Pick<TokenPayload, 'id' | 'permissions' | 'isSuperAdmin'>

export interface TokenPayload extends jwt.JwtPayload {
  id: string
  email: string
  permissions: string[]
  isSuperAdmin?: boolean
  type: TokenType
  sid?: string
  jti?: string
}
