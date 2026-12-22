import { createClient } from '@supabase/supabase-js'

/** Supabase нужен сайту только для входа. Ответ Google разбирает CallbackPage, а не сам клиент. */
export const createAuth = (url: string, publishableKey: string) =>
  createClient(url, publishableKey, { auth: { flowType: 'pkce', detectSessionInUrl: false } }).auth
