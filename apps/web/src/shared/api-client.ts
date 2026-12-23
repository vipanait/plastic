import type {
  AddMember, AddProduct, ApiErrorBody, Day, DayHistory, DayIssue, DayList, ErrorCode, Locale, Me, Member, Product, SaveDay, UpdateMember, UpdateProduct,
} from '@plastic/contracts'

const TIMEOUT_MS = 20_000

export class ApiError extends Error {
  readonly code: ErrorCode | 'NETWORK'
  readonly status: number
  readonly fields: string[]
  /** Что не так с позициями при сохранении дня. */
  readonly items: DayIssue[]

  constructor(code: ErrorCode | 'NETWORK', status: number, fields: string[] = [], items: DayIssue[] = []) {
    super(code)
    this.code = code
    this.status = status
    this.fields = fields
    this.items = items
  }
}

/** После такого ответа работать дальше нельзя: нужен новый вход или другой аккаунт. */
export type AccessLost = 'UNAUTHENTICATED' | 'ACCESS_NOT_ALLOWED'
export const isAccessLost = (code: string): code is AccessLost => code === 'UNAUTHENTICATED' || code === 'ACCESS_NOT_ALLOWED'

export interface ApiDeps {
  baseUrl: string
  getToken(): Promise<string | null>
  refresh(): Promise<string | null>
  onAccessLost(code: AccessLost): void | Promise<void>
  fetch?: typeof fetch
}
export type Api = ReturnType<typeof createApi>

export function createApi(deps: ApiDeps) {
  const fetch = deps.fetch ?? globalThis.fetch

  async function send(token: string, method: string, path: string, body?: object): Promise<Response> {
    try {
      return await fetch(`${deps.baseUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new ApiError('NETWORK', 0)
    }
  }

  async function request<T>(method: string, path: string, body?: object): Promise<T> {
    const token = await deps.getToken()
    let response = token ? await send(token, method, path, body) : null
    if (response?.status === 401) {
      const fresh = await deps.refresh()
      if (fresh) response = await send(fresh, method, path, body)
    }
    const answer = response ? await response.json().catch(() => null) : null
    if (response?.ok && answer !== null) return answer as T

    const error = response ? toError(response.status, answer as Partial<ApiErrorBody> | null) : new ApiError('UNAUTHENTICATED', 401)
    if (isAccessLost(error.code)) await deps.onAccessLost(error.code)
    throw error
  }

  return {
    me: () => request<Me>('GET', '/v1/me'),
    setLocale: (locale: Locale) => request<Me>('PATCH', '/v1/me', { locale }),
    listMembers: async () => (await request<{ members: Member[] }>('GET', '/v1/members')).members,
    addMember: (body: AddMember) => request<Member>('POST', '/v1/members', body),
    updateMember: (id: string, body: UpdateMember) => request<Member>('PATCH', `/v1/members/${encodeURIComponent(id)}`, body),
    listProducts: async () => (await request<{ products: Product[] }>('GET', '/v1/products')).products,
    addProduct: (body: AddProduct) => request<Product>('POST', '/v1/products', body),
    updateProduct: (id: string, body: UpdateProduct) => request<Product>('PATCH', `/v1/products/${encodeURIComponent(id)}`, body),
    /** Без периода — последние 7 дней. */
    listDays: (period?: { from: string; to: string }) => request<DayList>('GET', `/v1/days${period ? `?from=${period.from}&to=${period.to}` : ''}`),
    getDay: (date: string) => request<Day>('GET', `/v1/days/${date}`),
    saveDay: (date: string, body: SaveDay) => request<Day>('PATCH', `/v1/days/${date}`, body),
    dayHistory: (date: string, productId?: string) =>
      request<DayHistory>('GET', `/v1/days/${date}/history${productId ? `?product_id=${productId}` : ''}`),
  }
}

/** Ответ без нашего кода прислал не API, а хостинг. */
const toError = (status: number, body: Partial<ApiErrorBody> | null) =>
  new ApiError(body?.error?.code ?? 'INTERNAL_ERROR', status, body?.error?.fields, body?.error?.items)
