<script setup lang="ts">
import type { ReportProduct, TotalKey, TotalsReport } from '@plastic/contracts'
import { totalKeys } from '@plastic/domain'
import { computed, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuantity } from '../../shared/numbers.ts'
import ProductLink from './ProductLink.vue'
import ProcessingTable from './ProcessingTable.vue'
import { useReportView } from './report-view.ts'
import RollTable from './RollTable.vue'
import SalesTable from './SalesTable.vue'
import SizeCodesTable from './SizeCodesTable.vue'

const props = defineProps<{ report: TotalsReport }>()
const opened = defineModel<string[]>('opened', { required: true })
/** Таблица из ссылки, к которой уже прокрутили. */
const shown = defineModel<string | null>('shown', { required: true })
const { t } = useI18n()
const format = useQuantity()
const { view, adjust } = useReportView()

const products = computed(() => new Map(props.report.products.map((product) => [product.id, product])))
const quantity = (product: ReportProduct, qty: string) => (product.unit === 'pack' ? t('report.packs', { n: format(qty) }) : format(qty))
const tables = computed(() => totalKeys.map((key: TotalKey) => ({
  key, kg: props.report.tables[key].kg, items: props.report.tables[key].items.map((item) => ({ ...item, product: products.value.get(item.product_id)! })),
})))
const incoming = new Set<TotalKey>(['production', 'purchase', 'returned'])
const lemKeys = ['produced', 'sold', 'to_pp_pack', 'longsong_pp', 'out_other', 'closing'] as const

const titles = computed((): Record<string, string> => ({
  lem: 'Mesin Lem, kg', roll: 'Roll PP', processing: `${t('report.processing')}, kg`, size_codes: `${t('report.sizeCodes')}, kg`,
  ...Object.fromEntries(totalKeys.map((key) => [key, t(`total.${key}`)])),
}))
/** Таблица, на которую ведёт ссылка, раскрывается и оказывается на виду. Только один раз: при смене периода и по «Назад» экран не прыгает. */
watch(() => view.value.section, async (section) => {
  if (!section || section === shown.value) return
  shown.value = section
  opened.value = [...new Set([...opened.value, section])]
  await nextTick()
  document.getElementById(`table-${section}`)?.scrollIntoView({ block: 'start' })
}, { immediate: true })
function closeSection() {
  opened.value = opened.value.filter((name) => name !== view.value.section)
  void adjust({ section: undefined })
}
</script>

<template>
  <div>
    <v-chip v-if="view.section" closable color="primary" variant="tonal" class="mb-4" :close-label="$t('report.closeFilter')" @click:close="closeSection">
      {{ $t('report.openedFrom', { name: titles[view.section] }) }}
    </v-chip>
    <v-expansion-panels v-model="opened" multiple>
      <v-expansion-panel id="table-lem" value="lem" :title="titles.lem">
        <v-expansion-panel-text>
          <v-table>
            <tbody>
              <tr v-for="key in lemKeys" :key="key"><td>{{ $t(`lemTotal.${key}`) }}</td><td class="text-end">{{ format(report.lem[key]) }}</td></tr>
            </tbody>
          </v-table>
        </v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel v-if="report.roll.codes.length + report.roll.items.length > 0" id="table-roll" value="roll" title="Roll PP">
        <v-expansion-panel-text><RollTable :roll="report.roll" :products="products" /></v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel id="table-processing" value="processing" :title="titles.processing">
        <v-expansion-panel-text>
          <template v-if="report.processing.length === 0">{{ $t('report.noMoves') }}</template>
          <ProcessingTable v-else :rows="report.processing" />
        </v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel v-for="table in tables" :id="`table-${table.key}`" :key="table.key" :value="table.key">
        <v-expansion-panel-title>
          <span class="flex-grow-1">{{ $t(`total.${table.key}`) }}</span>
          <span class="text-no-wrap mx-4">{{ format(table.kg) }} kg</span>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <template v-if="table.items.length === 0">{{ $t('report.noMoves') }}</template>
          <SalesTable v-else-if="table.key === 'sales'" :table="report.tables.sales" :products="products" />
          <v-table v-else>
            <thead>
              <tr>
                <th>{{ $t('productForm.name') }}</th>
                <th class="text-end">{{ $t('report.quantity') }}</th>
                <th class="text-end">{{ $t('report.kg') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in table.items" :key="item.product_id">
                <td class="text-break"><ProductLink :product="item.product" :measure="incoming.has(table.key) ? 'in' : 'out'" /></td>
                <td class="text-end">{{ quantity(item.product, item.qty) }}</td>
                <td class="text-end">{{ format(item.kg) }}</td>
              </tr>
              <template v-if="table.key === 'out_other'">
                <tr v-for="row in report.reasons" :key="row.reason">
                  <td colspan="2">{{ $t('dayForm.reason') }}: {{ $t(`outReason.${row.reason}`) }}</td>
                  <td class="text-end">{{ format(row.kg) }}</td>
                </tr>
              </template>
              <tr class="font-weight-bold"><td colspan="2">{{ $t('report.total') }}</td><td class="text-end">{{ format(table.kg) }}</td></tr>
            </tbody>
          </v-table>
        </v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel v-if="report.all_size_codes.length > 0" id="table-size_codes" value="size_codes" :title="titles.size_codes">
        <v-expansion-panel-text><SizeCodesTable :codes="report.all_size_codes" /></v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>
  </div>
</template>

<style scoped>
/* Верхняя панель сайта не должна закрывать заголовок таблицы, к которой прокрутили. */
.v-expansion-panel {
  scroll-margin-top: 80px;
}
</style>
