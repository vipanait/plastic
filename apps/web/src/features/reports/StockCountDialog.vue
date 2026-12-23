<script setup lang="ts">
import type { Product, StockCount } from '@plastic/contracts'
import { countDifference, parseQuantity } from '@plastic/domain'
import { computed, onMounted, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'
import { ApiError } from '../../shared/api-client.ts'
import ConfirmDialog from '../../shared/ConfirmDialog.vue'
import { errorKey } from '../../shared/error-key.ts'
import { foldName } from '../../shared/fold-name.ts'
import { useNotice } from '../../shared/notice.ts'
import { useDifference, useQuantity, useUnit } from '../../shared/numbers.ts'
import { useSession } from '../auth/session.ts'
import QuantityField from '../days/QuantityField.vue'
import { isPeriod } from './periods.ts'

const props = defineProps<{ date: string; today: string; productId?: string | undefined }>()
/** После закрытия отчёт перечитывают: ответ на сохранение мог потеряться. */
const emit = defineEmits<{ close: [] }>()
const { mobile } = useDisplay()
const { api } = useSession()
const notice = useNotice()
const format = useQuantity()
const signed = useDifference()
const unitOf = useUnit()

const products = ref<Product[]>([])
const items = computed(() => products.value.filter((product) => product.status === 'active').map(({ id, name }) => ({ value: id, title: name })))
const productId = ref<string | null>(props.productId ?? null)
const date = ref(props.date)
const stock = ref<StockCount | null>(null)
const form = ref({ qty: '', note: '' })
/** Что подставил сайт. Набранное человеком отличается от этого. */
let filled = { ...form.value }
const wrong = ref(false)
const failure = ref<string | null>(null)
const busy = ref(false)
const cancelling = ref(false)

const validDate = computed(() => isPeriod(date.value, date.value, props.today))
const product = computed(() => products.value.find((item) => item.id === productId.value))
const actual = computed(() => {
  try {
    return parseQuantity(form.value.qty)
  } catch {
    return null
  }
})
const difference = computed(() => (stock.value && actual.value !== null ? signed(countDifference(stock.value.expected, actual.value)) : '—'))

onMounted(async () => {
  try {
    products.value = await api.listProducts()
  } catch (cause) {
    failure.value = errorKey(cause)
  }
})

let last = 0
/** Остаток по расчёту зависит от позиции и дня. Ответ на прежний выбор не нужен. */
async function read() {
  const mine = ++last
  stock.value = null
  if (!productId.value || !validDate.value) return
  try {
    const fresh = await api.getStockCount(productId.value, date.value)
    if (mine !== last) return
    stock.value = fresh
    const typed = form.value.qty !== filled.qty || form.value.note !== filled.note
    // Человек набрал остаток и поправил дату: число ему ещё нужно.
    if (fresh.count || !typed) {
      filled = { qty: fresh.count ? format(fresh.count.qty) : '', note: fresh.count?.note ?? '' }
      form.value = { ...filled }
    }
    wrong.value = false
  } catch (cause) {
    if (mine === last) failure.value = errorKey(cause)
  }
}
watch([productId, date], () => {
  failure.value = null
  void read()
}, { immediate: true })

async function send(work: () => Promise<unknown>, toast: string) {
  if (busy.value) return
  busy.value = true
  failure.value = null
  try {
    await work()
    notice.show(toast)
    emit('close')
  } catch (cause) {
    // Пересчёт изменил или отменил кто-то другой: показываем, что в базе сейчас.
    if (cause instanceof ApiError && (cause.code === 'VERSION_CONFLICT' || cause.code === 'COUNT_NOT_FOUND')) await read()
    failure.value = errorKey(cause)
  } finally {
    busy.value = false
    cancelling.value = false
  }
}

function save() {
  const [id, now, qty] = [productId.value, stock.value, actual.value]
  wrong.value = qty === null
  if (!id || !now || qty === null) return
  const note = form.value.note.trim() || null
  const { count } = now
  if (count && count.qty === qty && count.note === note) return emit('close')
  void send(() => (count ? api.changeStockCount(count.id, { version: count.version, qty, note }) : api.addStockCount({ product_id: id, date: date.value, qty, note })), 'toast.countSaved')
}
function cancelCount() {
  const count = stock.value?.count
  if (count) void send(() => api.changeStockCount(count.id, { version: count.version, status: 'cancelled' }), 'toast.countCancelled')
}
/** Та же высота, что у поля количества. */
const density = computed(() => (mobile.value ? 'comfortable' : 'compact'))
const matches = (title: string, query: string) => foldName(title).includes(foldName(query))
</script>

<template>
  <v-dialog :model-value="true" max-width="520" :fullscreen="mobile" :persistent="busy" scrollable @update:model-value="$emit('close')">
    <v-card :title="$t('count.title')">
      <v-card-text class="pt-3">
        <v-form id="count-form" class="d-flex flex-column ga-4" @submit.prevent="save">
          <v-alert v-if="failure" type="error" variant="tonal">{{ $t(failure) }}</v-alert>
          <v-autocomplete
            v-model="productId" :items="items" :label="$t('count.product')" :custom-filter="matches" :disabled="busy" :density="density" variant="outlined" hide-details
            :placeholder="$t('count.chooseProduct')" :no-data-text="$t('dayForm.nothing')"
          />
          <v-text-field
            v-model="date" type="date" :max="today" :label="$t('report.date')" :disabled="busy" :density="density" variant="outlined" hide-details="auto"
            :error-messages="validDate ? [] : [$t('count.wrongDate')]"
          />
          <template v-if="stock">
            <div v-if="product">{{ $t('productForm.unit') }}: {{ unitOf(product) }}</div>
            <div class="d-flex justify-space-between"><span>{{ $t('report.expected') }}</span><strong>{{ format(stock.expected) }}</strong></div>
            <QuantityField v-model="form.qty" :label="$t('count.actual')" :title="$t('count.actual')" :hint="$t('count.hint')" :wrong="wrong" :busy="busy" @update:model-value="wrong = false" />
            <div class="d-flex justify-space-between"><span>{{ $t('count.difference') }}</span><strong>{{ difference }}</strong></div>
            <v-textarea v-model="form.note" :label="$t('count.note')" :disabled="busy" maxlength="500" rows="2" auto-grow :density="density" variant="outlined" hide-details />
            <v-btn v-if="stock.count" variant="outlined" color="error" :disabled="busy" @click="cancelling = true">{{ $t('count.cancel') }}</v-btn>
          </template>
        </v-form>
      </v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn :disabled="busy" @click="$emit('close')">{{ $t('common.cancel') }}</v-btn>
        <v-btn type="submit" form="count-form" color="primary" variant="flat" :disabled="!stock" :loading="busy">{{ $t('common.save') }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
  <ConfirmDialog
    v-model="cancelling" :title="$t('count.cancelTitle')" :text="$t('count.cancelText')" :action="$t('count.cancel')" color="error" :busy="busy"
    @confirm="cancelCount"
  />
</template>
