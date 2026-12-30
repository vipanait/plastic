import type {
  AddMember, AddProduct, AddStockCount, ApiErrorBody, ChangeStockCount, Day, DayHistory, DayIssue, DayList, DayReport, DayStage, ErrorCode, Locale, Me, Member, Product,
  ChangeReason, Changes, ComparedKind, Comparison, ComparisonReport, FlowGroup, FlowMetric, ReportDays, ReportDetails, ReportSection, Review, StageMark, Stock, SaveDay, StockCount, TotalsReport, UpdateMember, UpdateProduct,
} from '@plastic/contracts'

const TIMEOUT_MS = 20_000

/** Необязательные параметры запроса. Пустые в адрес не попадают. */
const params = (values: Record<string, string | undefined>) => Object.entries(values).map(([name, value]) => (value ? `&${name}=${encodeURIComponent(value)}` : '')).join('')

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
    markStage: (date: string, stage: DayStage, mark: StageMark | null) => request<Day>('PUT', `/v1/days/${date}/stages/${stage}`, { mark }),
    dayHistory: (date: string, productId?: string) =>
      request<DayHistory>('GET', `/v1/days/${date}/history${productId ? `?product_id=${productId}` : ''}`),
    getStockCount: (productId: string, date: string) => request<StockCount>('GET', `/v1/stock-counts?product_id=${productId}&date=${date}`),
    addStockCount: (body: AddStockCount) => request<StockCount>('POST', '/v1/stock-counts', body),
    changeStockCount: (id: string, body: ChangeStockCount) => request<StockCount>('PATCH', `/v1/stock-counts/${id}`, body),
    /** Без даты — сегодня. */
    dayReport: (date?: string) => request<DayReport>('GET', `/v1/reports/day${date ? `?date=${date}` : ''}`),
    reportTotals: (from: string, to: string) => request<TotalsReport>('GET', `/v1/reports/totals?from=${from}&to=${to}`),
    reportComparison: (from: string, to: string, compare: Comparison, period: ComparedKind) =>
      request<ComparisonReport>('GET', `/v1/reports/comparison?from=${from}&to=${to}&compare=${compare}&period=${period}`),
    reportReview: (from: string, to: string) => request<Review>('GET', `/v1/reports/review?from=${from}&to=${to}`),
    reportChanges: (from: string, to: string, filter: { reason?: ChangeReason | undefined; product_id?: string | undefined; cursor?: string | undefined }) =>
      request<Changes>('GET', `/v1/reports/changes?from=${from}&to=${to}${params(filter)}`),
    reportStock: (date: string, filter: { show?: string | undefined; part?: string | undefined; q?: string | undefined; sort?: string | undefined; page?: string | undefined }) =>
      request<Stock>('GET', `/v1/reports/stock?date=${date}${params(filter)}`),
    reportDetails: (from: string, to: string, metric: FlowMetric, group: FlowGroup) =>
      request<ReportDetails>('GET', `/v1/reports/details?from=${from}&to=${to}&metric=${metric}&group=${group}`),
    reportDays: (from: string, to: string, section: ReportSection) => request<ReportDays>('GET', `/v1/reports/days?from=${from}&to=${to}&section=${section}`),
  }
}

/** Ответ без нашего кода прислал не API, а хостинг. */
const toError = (status: number, body: Partial<ApiErrorBody> | null) =>
  new ApiError(body?.error?.code ?? 'INTERNAL_ERROR', status, body?.error?.fields, body?.error?.items)
