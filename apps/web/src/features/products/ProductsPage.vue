<script setup lang="ts">
import type { Product } from '@plastic/contracts'
import { mdiMagnify, mdiPackageVariant, mdiPencilOutline, mdiPlus } from '@mdi/js'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useNotice } from '../../shared/notice.ts'
import { useUnit } from '../../shared/numbers.ts'
import { returnFocus } from '../../shared/return-focus.ts'
import { useSession } from '../auth/session.ts'
import ProductFormDialog from './ProductFormDialog.vue'
import { useProducts } from './use-products.ts'

const { t } = useI18n()
const { mobile } = useDisplay()
const { api } = useSession()
const notice = useNotice()
const list = useProducts(api)
const { products, filtered, onlyHidden, shown, query, kindFilter, showHidden, page, pages, loading, busy, error } = list
onMounted(list.load)

const kinds = computed(() => (['lem', 'raw', 'semi', 'finished', 'waste', 'roll'] as const).map((value) => ({ value, title: t(`kind.${value}`) })))
const kindOptions = computed(() => [{ value: null, title: t('products.allKinds') }, ...kinds.value])
const unitText = useUnit()
const details = (product: Product) =>
  [t(`kind.${product.kind}`), product.size_code ? t('products.code', { code: product.size_code }) : unitText(product)].join(' · ')

function reset() {
  query.value = ''
  kindFilter.value = null
}

const formOpen = ref(false)
returnFocus(formOpen)
const editedId = ref<string | null>(null)
// Берём из списка, чтобы форма видела свежую версию записи.
const edited = computed(() => products.value.find((product) => product.id === editedId.value) ?? null)
function openForm(product: Product | null) {
  editedId.value = product?.id ?? null
  formOpen.value = true
}
// Позиции больше нет, например данные заново перенесли из Excel. Без этого форма стала бы формой новой позиции.
watch(edited, (now) => {
  if (now || !formOpen.value || !editedId.value) return
  formOpen.value = false
  notice.show('error.PRODUCT_NOT_FOUND')
})
function saved(toast: string) {
  formOpen.value = false
  notice.show(toast)
}
</script>

<template>
  <v-container>
    <div v-if="!mobile" class="d-flex align-center justify-space-between mb-4">
      <h1 class="text-headline-small">{{ $t('nav.products') }}</h1>
      <v-btn color="primary" variant="flat" :prepend-icon="mdiPlus" @click="openForm(null)">{{ $t('products.add') }}</v-btn>
    </div>

    <LoadError v-if="error" :text="error" :busy="loading" @retry="list.load" />
    <LoadingState v-else-if="loading && products.length === 0" />
    <v-empty-state v-else-if="products.length === 0" :icon="mdiPackageVariant" :title="$t('products.noneTitle')" :text="$t('products.noneText')">
      <template #actions><v-btn color="primary" variant="tonal" :prepend-icon="mdiPlus" @click="openForm(null)">{{ $t('products.addLong') }}</v-btn></template>
    </v-empty-state>
    <!-- Не удалось обновить: прежний список остаётся под сообщением. -->
    <template v-if="products.length > 0">
      <v-row density="comfortable">
        <v-col cols="12" lg="6">
          <v-text-field
            v-model="query" type="text" :placeholder="$t('products.searchPlaceholder')" :aria-label="$t('products.search')"
            :prepend-inner-icon="mdiMagnify" variant="outlined" density="comfortable" hide-details
          />
        </v-col>
        <v-col cols="12" sm="6" lg="3">
          <v-select
            v-model="kindFilter" :items="kindOptions" :aria-label="$t('products.kindFilter')" variant="outlined"
            density="comfortable" hide-details
          />
        </v-col>
        <v-col cols="12" sm="6" lg="3">
          <v-switch v-model="showHidden" :label="$t('products.showHidden')" color="primary" hide-details />
        </v-col>
      </v-row>
      <p role="status" class="text-body-medium text-medium-emphasis my-3">{{ $t('common.items', { n: $n(filtered.length) }, filtered.length) }}</p>

      <v-empty-state
        v-if="filtered.length === 0" :icon="mdiMagnify" :title="$t('products.emptyTitle')" :text="$t(onlyHidden ? 'products.onlyHidden' : 'products.emptyText')"
      >
        <template #actions>
          <v-btn v-if="onlyHidden" color="primary" variant="tonal" @click="showHidden = true">{{ $t('products.showHidden') }}</v-btn>
          <v-btn v-else color="primary" variant="tonal" @click="reset">{{ $t('products.reset') }}</v-btn>
        </template>
      </v-empty-state>

      <!-- Строка целиком — одна кнопка, карандаш только показывает, что её можно открыть. -->
      <v-list v-else-if="mobile" lines="two" prepend-gap="12" border rounded="lg" class="py-0" role="group" :aria-label="$t('nav.products')">
        <v-list-item
          v-for="(product, n) in shown" :key="product.id" :border="n > 0 ? 't' : false" role="button" tabindex="0"
          @click="openForm(product)"
        >
          <v-list-item-title class="text-title-medium text-wrap text-break">{{ product.name }}</v-list-item-title>
          <v-list-item-subtitle>{{ details(product) }}</v-list-item-subtitle>
          <template #append>
            <v-chip v-if="product.status === 'hidden'" size="small">{{ $t('products.hidden') }}</v-chip>
            <v-icon :icon="mdiPencilOutline" class="ml-3" />
          </template>
        </v-list-item>
      </v-list>
      <v-card v-else flat border rounded="lg">
        <v-table>
          <thead>
            <tr>
              <th>{{ $t('productForm.name') }}</th>
              <th>{{ $t('productForm.kind') }}</th>
              <th>{{ $t('productForm.line') }}</th>
              <th>{{ $t('productForm.unit') }}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="product in shown" :key="product.id">
              <td class="text-break">
                {{ product.name }}
                <v-chip v-if="product.status === 'hidden'" size="small" class="ml-2">{{ $t('products.hidden') }}</v-chip>
              </td>
              <td>
                {{ $t(`kind.${product.kind}`) }}<template v-if="product.size_code"> · {{ $t('products.code', { code: product.size_code }) }}</template>
              </td>
              <td>{{ product.line ? $t(`line.${product.line}`) : '' }}</td>
              <td>{{ unitText(product) }}</td>
              <td class="text-end">
                <v-btn :icon="mdiPencilOutline" variant="text" :aria-label="$t('products.edit')" @click="openForm(product)" />
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
      <v-pagination v-if="pages > 1" v-model="page" :length="pages" :total-visible="mobile ? 3 : 7" :aria-label="$t('products.pages')" class="mt-4" />
    </template>

    <ProductFormDialog
      v-model="formOpen" :product="edited" :kinds="kinds" :busy="busy" :add="list.add" :update="list.update" @saved="saved"
    />
  </v-container>

  <v-footer v-if="mobile && products.length > 0" app border="t">
    <v-btn block color="primary" variant="flat" min-height="48" :prepend-icon="mdiPlus" @click="openForm(null)">{{ $t('products.addLong') }}</v-btn>
  </v-footer>
</template>
