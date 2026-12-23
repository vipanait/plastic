<script setup lang="ts">
import type { AddProduct, Product, ProductKind, ProductLine, ProductUnit } from '@plastic/contracts'
import { parseQuantity, parseSize, Product as Rules, ProductionError, sizeCode } from '@plastic/domain'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { ApiError } from '../../shared/api-client.ts'
import { errorKey } from '../../shared/error-key.ts'
import type { ProductChange } from './use-products.ts'

const props = defineProps<{
  /** null — добавляем новую. */
  product: Product | null
  kinds: { value: ProductKind; title: string }[]
  busy: boolean
  add: (body: AddProduct) => Promise<boolean>
  update: (product: Product, change: ProductChange) => Promise<boolean>
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [toast: string] }>()

const { t, n } = useI18n()
const { mobile } = useDisplay()

type Field = 'name' | 'line' | 'kg_per_pack'
/** none — «не участвует в переработке», null — ещё не выбрано. */
const form = reactive({ kind: 'lem' as ProductKind, name: '', line: null as ProductLine | 'none' | null, unit: 'kg' as ProductUnit, weight: '' })
const errors = reactive<Record<Field, string | null>>({ name: null, line: null, kg_per_pack: null })
const failure = ref<string | null>(null)

const clearErrors = () => Object.assign(errors, { name: null, line: null, kg_per_pack: null })
function fill() {
  const { product } = props
  Object.assign(form, {
    kind: product?.kind ?? 'lem',
    name: product?.name ?? '',
    line: product ? (product.line ?? 'none') : null,
    unit: product?.unit ?? 'kg',
    weight: product?.kg_per_pack ? n(Number(product.kg_per_pack), { maximumFractionDigits: 2 }) : '',
  })
  clearErrors()
}
watch(open, (now) => {
  if (!now) return
  failure.value = null
  fill()
}, { immediate: true })
// Запись изменил кто-то другой: показываем новые данные, иначе сохранение затёрло бы их.
watch(() => props.product?.version, fill)

const locked = computed(() => props.product?.has_entries ?? false)
const isSize = computed(() => form.kind === 'lem')
const hasLine = computed(() => form.kind === 'semi' || form.kind === 'finished')
const lines = computed(() => (['flexible', 'warna', 'pop_ice', 'none'] as const).map((value) => ({ value, title: t(`line.${value}`) })))
const sizeHint = computed(() => {
  try {
    const size = parseSize(form.name)
    return t('productForm.sizeResult', { name: size.name, code: sizeCode(size) })
  } catch {
    return t('productForm.sizeHint')
  }
})

/** Правила те же, что в API: они лежат в домене. */
function read() {
  clearErrors()
  if (hasLine.value && form.line === null) {
    errors.line = 'productForm.lineRequired'
    return null
  }
  const packs = !isSize.value && form.unit === 'pack'
  let field: Field = 'kg_per_pack'
  try {
    const kgPerPack = packs ? parseQuantity(form.weight) : null
    field = 'name'
    const { state } = Rules.create('new', {
      kind: form.kind, name: form.name, line: hasLine.value && form.line !== 'none' ? form.line : null, unit: packs ? 'pack' : 'kg', kgPerPack,
    }, { sortOrder: 0, createdBy: null })
    return { kind: state.kind, name: state.name, line: state.line, unit: state.unit, kg_per_pack: state.kgPerPack }
  } catch (error) {
    if (!(error instanceof ProductionError)) throw error
    errors[error.field === 'kg_per_pack' ? 'kg_per_pack' : field] = `error.${error.code}`
    return null
  }
}

function fail(error: unknown) {
  const field = error instanceof ApiError ? error.fields.find((name): name is Field => name in errors) : undefined
  if (field) errors[field] = errorKey(error)
  else failure.value = errorKey(error)
}

async function submit() {
  failure.value = null
  const values = read()
  if (!values) return
  const { product } = props
  try {
    if (!product) {
      const { kind, name, line, unit, kg_per_pack } = values
      const body: AddProduct = { kind, name, ...(line ? { line } : {}), ...(kg_per_pack ? { unit, kg_per_pack } : {}) }
      if (await props.add(body)) emit('saved', 'toast.productAdded')
      return
    }
    const change = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== product[key as keyof typeof values])) as ProductChange
    if (Object.keys(change).length === 0) open.value = false
    else if (await props.update(product, change)) emit('saved', 'toast.saved')
  } catch (error) {
    fail(error)
  }
}

async function toggle(product: Product) {
  failure.value = null
  const hide = product.status === 'active'
  try {
    if (await props.update(product, { status: hide ? 'hidden' : 'active' })) emit('saved', hide ? 'toast.productHidden' : 'toast.productShown')
  } catch (error) {
    fail(error)
  }
}
const messages = (field: Field) => (errors[field] ? [t(errors[field])] : [])
</script>

<template>
  <v-dialog v-model="open" max-width="520" :fullscreen="mobile" :persistent="busy" scrollable>
    <v-card :title="$t(product ? 'productForm.editTitle' : 'productForm.addTitle')" :subtitle="product?.name">
      <v-card-text class="pt-3">
        <v-form id="product-form" class="d-flex flex-column ga-2" @submit.prevent="submit">
          <v-alert v-if="failure" type="error" variant="tonal">{{ $t(failure) }}</v-alert>
          <v-select v-model="form.kind" :items="kinds" :label="$t('productForm.kind')" :disabled="locked" variant="outlined" @update:model-value="clearErrors" />
          <v-text-field
            v-model="form.name" :label="$t(isSize ? 'productForm.size' : 'productForm.name')" variant="outlined" autocomplete="off"
            autocapitalize="characters" maxlength="120" :hint="isSize ? sizeHint : undefined" :persistent-hint="isSize"
            :error-messages="messages('name')" @update:model-value="errors.name = null"
          />
          <v-select
            v-if="hasLine" v-model="form.line" :items="lines" :label="$t('productForm.line')" :disabled="locked" variant="outlined"
            :error-messages="messages('line')" @update:model-value="errors.line = null"
          />
          <template v-if="!isSize">
            <v-radio-group v-model="form.unit" :label="$t('productForm.unit')" :disabled="locked" color="primary" inline hide-details>
              <v-radio value="kg" :label="$t('unit.kg')" />
              <v-radio value="pack" :label="$t('unit.pack')" />
            </v-radio-group>
            <v-text-field
              v-if="form.unit === 'pack'" v-model="form.weight" :label="$t('productForm.weight')" :disabled="locked" variant="outlined"
              inputmode="decimal" autocomplete="off" class="mt-2" :error-messages="messages('kg_per_pack')"
              @update:model-value="errors.kg_per_pack = null"
            />
          </template>
          <v-alert v-if="locked || !product" variant="tonal" density="compact" :text="$t(locked ? 'productForm.locked' : 'productForm.newHint')" />
          <v-btn v-if="product && !product.is_pp_pack" block variant="outlined" class="mt-2" :disabled="busy" @click="toggle(product)">
            {{ $t(product.status === 'active' ? 'products.hide' : 'products.show') }}
          </v-btn>
        </v-form>
      </v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn :disabled="busy" @click="open = false">{{ $t('common.cancel') }}</v-btn>
        <v-btn type="submit" form="product-form" color="primary" variant="flat" :loading="busy">
          {{ $t(product ? 'common.save' : 'products.add') }}
        </v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
