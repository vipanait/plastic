<script setup lang="ts">
import type { AddProduct, Product, ProductKind, ProductLine, ProductUnit } from '@plastic/contracts'
import { parseQuantity, type ProductDetails, Product as Rules, ProductionError, productSize, sizeCode } from '@plastic/domain'
import { computed, nextTick, reactive, ref, watch } from 'vue'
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

/** Линии, из которых можно выбрать. У сырья и отходов это только производство рулонов (PRD-15). */
const linesOf: Partial<Record<ProductKind, readonly ProductLine[]>> = { semi: ['flexible', 'warna', 'pop_ice'], finished: ['flexible', 'warna', 'pop_ice', 'pp'], raw: ['pp'], waste: ['pp'] }

const showWeight = (weight: string) => n(Number(weight), { maximumFractionDigits: 2 })
const clearErrors = () => Object.assign(errors, { name: null, line: null, kg_per_pack: null })
function fill() {
  const { product } = props
  Object.assign(form, {
    kind: product?.kind ?? 'lem',
    name: product?.name ?? '',
    // У размеров линии не бывает: после смены раздела её нужно выбрать.
    line: product?.line ?? (product && linesOf[product.kind] ? 'none' : null),
    unit: product?.unit ?? 'kg',
    weight: product?.kg_per_pack ? showWeight(product.kg_per_pack) : '',
  })
  clearErrors()
}
watch(open, (now) => {
  if (!now) return
  failure.value = null
  fill()
}, { immediate: true })
// Запись изменил кто-то другой или по ней появились записи: показываем новые данные, иначе сохранение затёрло бы их.
watch(() => [props.product?.version, props.product?.has_entries], fill)

const locked = computed(() => props.product?.has_entries ?? false)
const isSize = computed(() => form.kind === 'lem' || form.kind === 'roll')
/** Сырьё и отходы: обычно не для рулонов, поэтому выбор уже сделан. */
const ownMaterial = computed(() => form.kind === 'raw' || form.kind === 'waste')
const hasLine = computed(() => form.kind in linesOf)
const lines = computed(() => [...(linesOf[form.kind] ?? []), 'none' as const].map((value) => ({ value, title: t(value === 'none' && ownMaterial.value ? 'line.notPp' : `line.${value}`) })))
/** Прежняя линия новому разделу не подходит. */
function changeKind() {
  clearErrors()
  form.line = ownMaterial.value ? 'none' : null
}
const sizeHint = computed(() => {
  try {
    const size = productSize(form.kind, form.name)!
    return t('productForm.sizeResult', { name: size.name, code: sizeCode(size) })
  } catch {
    return t(form.kind === 'roll' ? 'productForm.rollHint' : 'productForm.sizeHint')
  }
})

/** Показывает, как понято введённое число (PRD-7). */
function formatWeight() {
  try {
    form.weight = showWeight(parseQuantity(form.weight))
  } catch {
    // Ошибку покажет сохранение.
  }
}

const check = (details: Partial<ProductDetails>) =>
  Rules.create('new', { kind: 'raw', name: 'X', line: null, unit: 'kg', kgPerPack: null, ...details }, { sortOrder: 0, createdBy: null }).state
function attempt<T>(field: Field, read: () => T): T | null {
  try {
    return read()
  } catch (error) {
    if (!(error instanceof ProductionError)) throw error
    errors[field] = error.code === 'INVALID_PRODUCT' ? 'productForm.weightRange' : `error.${error.code}`
    return null
  }
}

/** Правила те же, что в API: они лежат в домене. Поля проверяются по отдельности, чтобы показать все ошибки сразу. */
function read() {
  clearErrors()
  const packs = !isSize.value && form.unit === 'pack'
  const name = attempt('name', () => check({ kind: isSize.value ? form.kind : 'raw', name: form.name }).name)
  const kgPerPack = packs ? attempt('kg_per_pack', () => check({ unit: 'pack', kgPerPack: parseQuantity(form.weight) }).kgPerPack) : null
  if (hasLine.value && form.line === null) errors.line = 'productForm.lineRequired'
  if (name === null || Object.values(errors).some(Boolean)) return null
  return {
    kind: form.kind, name, line: hasLine.value && form.line !== 'none' ? form.line : null, unit: packs ? 'pack' as const : 'kg' as const, kg_per_pack: kgPerPack,
  }
}
/** Только то, что отличается от сохранённого. */
const changes = (product: Product, values: NonNullable<ReturnType<typeof read>>) =>
  Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== product[key as keyof typeof values])) as ProductChange

async function fail(error: unknown) {
  // Сначала форма перечитает запись, потом появится причина: перечитывание убирает прежние ошибки.
  await nextTick()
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
    const change = changes(product, values)
    if (Object.keys(change).length === 0) open.value = false
    else if (await props.update(product, change)) emit('saved', 'toast.saved')
  } catch (error) {
    await fail(error)
  }
}

async function toggle(product: Product) {
  failure.value = null
  const values = read()
  if (!values) return
  const hide = product.status === 'active'
  try {
    if (await props.update(product, { ...changes(product, values), status: hide ? 'hidden' : 'active' })) emit('saved', hide ? 'toast.productHidden' : 'toast.productShown')
  } catch (error) {
    await fail(error)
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
          <v-select v-model="form.kind" :items="kinds" :label="$t('productForm.kind')" :disabled="locked" variant="outlined" @update:model-value="changeKind" />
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
              @blur="formatWeight" @update:model-value="errors.kg_per_pack = null"
            />
          </template>
          <v-alert v-if="locked || !product" variant="tonal" density="compact" :text="$t(locked ? 'productForm.locked' : 'productForm.newHint')" />
          <template v-if="product && !product.is_pp_pack">
            <v-divider class="my-4" />
            <v-btn block variant="outlined" min-height="48" :disabled="busy" @click="toggle(product)">
              {{ $t(product.status === 'active' ? 'products.hide' : 'products.show') }}
            </v-btn>
          </template>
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
