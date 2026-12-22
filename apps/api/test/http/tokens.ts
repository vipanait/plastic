import { exportJWK, generateKeyPair, SignJWT } from 'jose'

/** Локальная замена ключей Supabase: пара ES256, открытая часть которой отдаётся проверяющему. */
export const issuer = 'https://project-ref.supabase.co/auth/v1'
const kid = 'test-key'
const own = await generateKeyPair('ES256', { extractable: true })
const foreign = await generateKeyPair('ES256')
export const jwks = { keys: [{ ...(await exportJWK(own.publicKey)), kid, alg: 'ES256', use: 'sig' }] }

type Overrides = { iss?: string; aud?: string; exp?: number | null; sub?: string | null; foreignKey?: boolean }

export function token(sub: string, overrides: Overrides = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const jwt = new SignJWT({ role: 'authenticated', email: 'not-trusted@example.com' })
    .setProtectedHeader({ alg: 'ES256', kid })
    .setIssuer(overrides.iss ?? issuer)
    .setAudience(overrides.aud ?? 'authenticated')
    .setIssuedAt(now - 7200)
  if (overrides.sub !== null) jwt.setSubject(overrides.sub ?? sub)
  if (overrides.exp !== null) jwt.setExpirationTime(overrides.exp ?? now + 600)
  return jwt.sign(overrides.foreignKey ? foreign.privateKey : own.privateKey)
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const claims = (sub: string) => ({ iss: issuer, aud: 'authenticated', sub, exp: Math.floor(Date.now() / 1000) + 600 })

export const unsignedToken = (sub: string) => `${encode({ alg: 'none' })}.${encode(claims(sub))}.`

/** Классическая атака: открытый ключ использован как секрет HS256. */
export const hs256Token = (sub: string) =>
  new SignJWT(claims(sub)).setProtectedHeader({ alg: 'HS256', kid }).sign(new TextEncoder().encode(JSON.stringify(jwks.keys[0])))
