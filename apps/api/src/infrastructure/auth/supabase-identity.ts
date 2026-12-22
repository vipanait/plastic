import { z } from 'zod'
import type { IdentityProvider } from '../../application/access/ports.ts'

const TIMEOUT_MS = 5000

const userSchema = z.object({
  id: z.uuid(),
  identities: z
    .array(
      z.object({
        provider: z.string(),
        identity_data: z.object({ email: z.string().optional(), email_verified: z.boolean().optional() }).nullish(),
      }),
    )
    .nullish(),
})

/**
 * Берёт email из данных самого Google. Полям user_metadata не доверяем: человек может менять их сам (FND-7).
 */
export const createSupabaseIdentity = (options: {
  supabaseUrl: string
  publishableKey: string
  fetch?: typeof fetch
}): IdentityProvider => ({
  async getGoogleIdentity(accessToken) {
    const response = await (options.fetch ?? fetch)(`${options.supabaseUrl}/auth/v1/user`, {
      headers: { authorization: `Bearer ${accessToken}`, apikey: options.publishableKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status >= 500) throw new Error(`Supabase Auth ответил ${response.status}`)
    if (!response.ok) return null
    const user = userSchema.parse(await response.json())
    const google = user.identities?.find(({ provider }) => provider === 'google')?.identity_data
    if (!google?.email || google.email_verified !== true) return null
    return { authUserId: user.id, email: google.email }
  },
})
