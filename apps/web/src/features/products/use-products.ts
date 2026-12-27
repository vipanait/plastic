import type { AddProduct, Product, ProductKind, UpdateProduct } from '@plastic/contracts'
import { computed, ref, watch } from 'vue'
import { type Api, ApiError } from '../../shared/api-client.ts'
import { errorKey } from '../../shared/error-key.ts'
import { foldName } from '../../shared/fold-name.ts'

export type ProductChange = Omit<UpdateProduct, 'version'>
const PAGE_SIZE = 50

export function useProducts(api: Pick<Api, 'listProducts' | 'addProduct' | 'updateProduct'>) {
  const products = ref<Product[]>([])
  const query = ref('')
  const kindFilter = ref<ProductKind | null>(null)
  const showHidden = ref(false)
  const page = ref(1)
  const loading = ref(false)
  const busy = ref(false)
  /** Ключ текста, если список не загрузился. */
  const error = ref<string | null>(null)

  const matching = computed(() => {
    const text = foldName(query.value)
    return products.value.filter((product) => (!kindFilter.value || product.kind === kindFilter.value) && foldName(product.name).includes(text))
  })
  const filtered = computed(() => matching.value.filter((product) => showHidden.value || product.status === 'active'))
  /** Подходят только скрытые: сброс поиска их не покажет. */
  const onlyHidden = computed(() => filtered.value.length === 0 && matching.value.length > 0)
  const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))
  const shown = computed(() => filtered.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))
  watch([query, kindFilter, showHidden], () => { page.value = 1 })
  watch(pages, (count) => { page.value = Math.min(page.value, count) })

  /** Возвращает причину, если список не загрузился. */
  async function load(): Promise<unknown> {
    loading.value = true
    try {
      products.value = await api.listProducts()
      error.value = null
      return null
    } catch (cause) {
      error.value = errorKey(cause)
      return cause
    } finally {
      loading.value = false
    }
  }

  /** false — другой запрос ещё идёт, этот не отправлен. */
  async function save(request: () => Promise<Product>, place: (saved: Product) => unknown): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    try {
      await place(await request())
      return true
    } catch (cause) {
      // Список на экране устарел: перечитываем, чтобы повтор был по свежим данным.
      const stale = ['VERSION_CONFLICT', 'PRODUCT_NOT_FOUND', 'PRODUCT_HAS_ENTRIES']
      const failed = cause instanceof ApiError && stale.includes(cause.code) ? await load() : null
      throw failed ?? cause
    } finally {
      busy.value = false
    }
  }

  return {
    products, filtered, onlyHidden, shown, query, kindFilter, showHidden, page, pages, loading, busy, error, load,
    // Место новой позиции в порядке формы знает сервер.
    add: (body: AddProduct) => save(() => api.addProduct(body), load),
    update: (product: Product, change: ProductChange) =>
      save(
        () => api.updateProduct(product.id, { version: product.version, ...change }),
        (saved) => {
          products.value = products.value.map((item) => (item.id === saved.id ? saved : item))
          // Эти поля меняют место позиции в списке.
          if ('name' in change || 'kind' in change || 'line' in change) return load()
        },
      ),
  }
}
