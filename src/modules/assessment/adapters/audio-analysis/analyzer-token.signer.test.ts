import { generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { describe, expect, it } from 'vitest'
import { AUDIO_GATE_LIMITS } from '../../assessment.constants'
import { AnalyzerTokenSigner } from './analyzer-token.signer'

describe('AnalyzerTokenSigner', () => {
  it('signs an ES256 at+jwt token matching the speprove-analyzer contract', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', {
      namedCurve: 'P-256',
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    })

    const signer = new AnalyzerTokenSigner()
    const token = signer.sign('vad', {
      privateKey,
      keyId: 'key-1',
      issuer: 'speprove-be',
      audience: 'speprove-analyzer'
    })
    const decoded = jwt.decode(token, { complete: true })
    expect(decoded).not.toBeNull()
    expect(decoded?.header).toMatchObject({
      alg: 'ES256',
      typ: 'at+jwt',
      kid: 'key-1'
    })

    const verified = jwt.verify(token, publicKey, {
      algorithms: ['ES256'],
      issuer: 'speprove-be',
      audience: 'speprove-analyzer'
    }) as jwt.JwtPayload

    expect(verified.scope).toBe('vad')
    expect(typeof verified.jti).toBe('string')
    expect((verified.jti as string).length).toBeGreaterThan(0)
    expect(typeof verified.iat).toBe('number')
    expect(typeof verified.exp).toBe('number')
    expect((verified.exp as number) - (verified.iat as number)).toBe(AUDIO_GATE_LIMITS.TOKEN_TTL_SECONDS)
  })
})
