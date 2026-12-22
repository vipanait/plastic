import { errors, type JWTVerifyGetKey, jwtVerify } from 'jose'
import type { TokenVerifier } from '../../application/access/ports.ts'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Ошибки, в которых виноват токен. Остальные, например недоступность ключей, пробрасываем. */
const invalidToken = [
  errors.JWTInvalid,
  errors.JWTExpired,
  errors.JWTClaimValidationFailed,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JOSEAlgNotAllowed,
  errors.JOSENotSupported,
  errors.JWKSNoMatchingKey,
]

export const createTokenVerifier = (options: { issuer: string; keys: JWTVerifyGetKey }): TokenVerifier => ({
  async verify(accessToken) {
    try {
      const { payload } = await jwtVerify(accessToken, options.keys, {
        algorithms: ['ES256'],
        issuer: options.issuer,
        audience: 'authenticated',
        requiredClaims: ['sub', 'exp'],
      })
      return payload.sub !== undefined && UUID.test(payload.sub) ? payload.sub : null
    } catch (error) {
      if (invalidToken.some((type) => error instanceof type)) return null
      throw error
    }
  },
})
