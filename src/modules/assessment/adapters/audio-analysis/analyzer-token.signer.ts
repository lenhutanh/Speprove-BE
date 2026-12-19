import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { AUDIO_GATE_LIMITS } from '../../assessment.constants'
import { ANALYZER_JWT } from './analyzer.constants'

export interface AnalyzerTokenSignerConfig {
  privateKey: string
  keyId: string
  issuer: string
  audience: string
}

@singleton()
export class AnalyzerTokenSigner {
  public sign(scope: string, override?: AnalyzerTokenSignerConfig): string {
    const cfg = override ?? {
      privateKey: env.AUDIO_GATE.JWT_PRIVATE_KEY,
      keyId: env.AUDIO_GATE.JWT_KEY_ID,
      issuer: env.AUDIO_GATE.JWT_ISSUER,
      audience: env.AUDIO_GATE.JWT_AUDIENCE
    }

    return jwt.sign({ scope }, cfg.privateKey, {
      algorithm: ANALYZER_JWT.ALGORITHM,
      keyid: cfg.keyId,
      issuer: cfg.issuer,
      audience: cfg.audience,
      jwtid: randomUUID(),
      expiresIn: AUDIO_GATE_LIMITS.TOKEN_TTL_SECONDS,
      header: {
        alg: ANALYZER_JWT.ALGORITHM,
        typ: ANALYZER_JWT.TYPE
      }
    })
  }
}
