import { createLocalJWKSet } from 'jose'
import { expect, it } from 'vitest'
import { hs256Token, issuer, jwks, token, unsignedToken } from '../../../test/http/tokens.ts'
import { createTokenVerifier } from './token-verifier.ts'

const sub = '11111111-1111-4111-8111-111111111111'
const verifier = createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) })
const past = Math.floor(Date.now() / 1000) - 3600

it('возвращает id пользователя из действительного токена', async () => {
  expect(await verifier.verify(await token(sub))).toBe(sub)
})

it.each([
  ['истёк', () => token(sub, { exp: past })],
  ['без срока', () => token(sub, { exp: null })],
  ['чужая подпись', () => token(sub, { foreignKey: true })],
  ['чужой issuer', () => token(sub, { iss: 'https://other.supabase.co/auth/v1' })],
  ['чужая aud', () => token(sub, { aud: 'anon' })],
  ['без sub', () => token(sub, { sub: null })],
  ['sub не UUID', () => token('admin')],
  ['alg none', () => unsignedToken(sub)],
  ['HS256', () => hs256Token(sub)],
  ['мусор', () => 'abc'],
  ['пустой', () => ''],
])('токен отклонён: %s', async (_name, make) => {
  expect(await verifier.verify(await make())).toBeNull()
})

it('недоступность ключей — ошибка, а не «неверный токен»', async () => {
  const offline = createTokenVerifier({ issuer, keys: () => Promise.reject(new TypeError('fetch failed')) })
  await expect(offline.verify(await token(sub))).rejects.toThrowError('fetch failed')
})
