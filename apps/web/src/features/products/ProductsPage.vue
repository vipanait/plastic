<script setup lang="ts">
import type { Product } from '@plastic/contracts'
import { mdiMagnify, mdiPackageVariant, mdiPencilOutline, mdiPlus } from '@mdi/js'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useNotice } from '../../shared/notice.ts'
import { useSession } from '../auth/session.ts'
import ProductFormDialog from './ProductFormDialog.vue'
import { useProducts } from './use-products.ts'

const { t, n } = useI18n()
const { mobile } = useDisplay()
const { api } = useSession()
const notice = useNotice()
const list = useProducts(api)
const { products, filtered, shown, query, kindFilter, showHidden, page, pages, loading, busy, error } = list
onMounted(list.load)

const kinds = computed(() => (['lem', 'raw', 'semi', 'finished', 'waste'] as const).map((value) => ({ value, title: t(`kind.${value}`) })))
const kindOptions = computed(() => [{ value: null, title: t('products.allKinds') }, ...kinds.value])
const unitText = (product: Product) =>
  product.kg_per_pack === null ? t('unit.kg') : t('unit.packWeight', { kg: n(Number(product.kg_per_pack), { maximumFractionDigits: 2 }) })
const details = (product: Product) =>
  [t(`kind.${product.kind}`), product.size_code ? t('products.code', { code: product.size_code }) : unitText(product)].join(' · ')

function reset() {
  query.value = ''
  kindFilter.value = null
}

const formOpen = ref(false)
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
      <h1 class="text-headline-medium">{{ $t('nav.products') }}</h1>
      <v-btn color="primary" :prepend-icon="mdiPlus" @click="openForm(null)">{{ $t('products.add') }}</v-btn>
    </div>

    <LoadError v-if="error" :text="error" :busy="loading" @retry="list.load" />
    <LoadingState v-else-if="loading && products.length === 0" />
    <template v-else>
      <v-btn v-if="mobile" block color="primary" class="mb-4" :prepend-icon="mdiPlus" @click="openForm(null)">
        {{ $t('products.addLong') }}
      </v-btn>
      <v-row density="comfortable" class="mb-2">
        <v-col cols="12" md="6">
          <v-text-field
            v-model="query" type="text" :placeholder="$t('products.searchPlaceholder')" :aria-label="$t('products.search')"
            :prepend-inner-icon="mdiMagnify" variant="outlined" density="comfortable" hide-details
          />
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-select
            v-model="kindFilter" :items="kindOptions" :aria-label="$t('products.kindFilter')" variant="outlined"
            density="comfortable" hide-details
          />
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-switch v-model="showHidden" :label="$t('products.showHidden')" color="primary" hide-details />
        </v-col>
      </v-row>

      <v-empty-state
        v-if="products.length === 0" :icon="mdiPackageVariant" :title="$t('products.noneTitle')" :text="$t('products.noneText')"
      />
      <v-empty-state
        v-else-if="filtered.length === 0" :icon="mdiMagnify" :title="$t('products.emptyTitle')" :text="$t('products.emptyText')"
      >
        <template #actions><v-btn color="primary" variant="text" @click="reset">{{ $t('products.reset') }}</v-btn></template>
      </v-empty-state>

      <v-list v-else-if="mobile" lines="two">
        <v-list-item v-for="product in shown" :key="product.id" :title="product.name" :subtitle="details(product)" class="px-0">
          <template #append>
            <v-chip v-if="product.status === 'hidden'" size="small">{{ $t('products.hidden') }}</v-chip>
            <v-btn :icon="mdiPencilOutline" variant="text" :aria-label="$t('products.edit')" @click="openForm(product)" />
          </template>
        </v-list-item>
      </v-list>
      <v-table v-else>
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
      <v-pagination v-if="pages > 1" v-model="page" :length="pages" :total-visible="mobile ? 3 : 7" :aria-label="$t('products.pages')" class="mt-4" />
    </template>

    <ProductFormDialog
      v-model="formOpen" :product="edited" :kinds="kinds" :busy="busy" :add="list.add" :update="list.update" @saved="saved"
    />
  </v-container>
</template>
