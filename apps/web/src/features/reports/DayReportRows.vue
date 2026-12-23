<script setup lang="ts">
import type { DayReport } from '@plastic/contracts'
import { countDifference } from '@plastic/domain'
import { mdiScaleBalance } from '@mdi/js'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { useDifference, useQuantity } from '../../shared/numbers.ts'

type Row = DayReport['products'][number]
defineProps<{ rows: Row[] }>()
defineEmits<{ correct: [productId: string] }>()
const { t } = useI18n()
const { mobile } = useDisplay()
const format = useQuantity()
const signed = useDifference()

/** То, что объясняет числа строки. */
function notes({ kg_per_pack, status, returned, out_other, out_reason, count, expected }: Row): string[] {
  return [
    ...(status === 'hidden' ? [t('products.hidden')] : []),
    ...(kg_per_pack ? [t('unit.packWeight', { kg: format(kg_per_pack) })] : []),
    ...(returned === '0' ? [] : [`${t('dayForm.returned')}: ${format(returned)}`]),
    ...(out_reason ? [`${t('dayForm.outOther')}: ${format(out_other)}, ${t(`outReason.${out_reason}`)}`] : []),
    ...(count === null ? [] : expected === null ? [t('report.initialNote', { qty: format(count) })]
      : [t('report.countNote', { qty: format(count), expected: format(expected), difference: signed(countDifference(expected, count)) })]),
  ]
}
</script>

<template>
  <v-list v-if="mobile" lines="two">
    <v-list-item v-for="row in rows" :key="row.id" :title="row.name" class="px-0">
      <div>{{ $t('dayForm.opening') }} {{ format(row.opening) }} · {{ $t('dayForm.in') }} {{ format(row.in) }} · {{ $t('dayForm.out') }} {{ format(row.out) }}</div>
      <div class="font-weight-medium">{{ $t('dayForm.closing') }} {{ format(row.closing) }}</div>
      <div v-for="note in notes(row)" :key="note" class="text-body-small">{{ note }}</div>
      <template #append>
        <v-btn v-if="row.status === 'active'" :icon="mdiScaleBalance" variant="text" :aria-label="`${row.name}: ${$t('count.open')}`" @click="$emit('correct', row.id)" />
      </template>
    </v-list-item>
  </v-list>
  <v-table v-else>
    <thead>
      <tr>
        <th style="width: 44%">{{ $t('productForm.name') }}</th>
        <th class="text-end">{{ $t('dayForm.opening') }}</th>
        <th class="text-end">{{ $t('dayForm.in') }}</th>
        <th class="text-end">{{ $t('dayForm.out') }}</th>
        <th class="text-end">{{ $t('dayForm.closing') }}</th>
        <th style="width: 64px" />
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.id">
        <td class="text-break py-1">
          {{ row.name }}
          <div v-for="note in notes(row)" :key="note" class="text-body-small">{{ note }}</div>
        </td>
        <td class="text-end">{{ format(row.opening) }}</td>
        <td class="text-end">{{ format(row.in) }}</td>
        <td class="text-end">{{ format(row.out) }}</td>
        <td class="text-end font-weight-medium">{{ format(row.closing) }}</td>
        <td class="text-end">
          <v-btn v-if="row.status === 'active'" :icon="mdiScaleBalance" variant="text" density="comfortable" :aria-label="`${row.name}: ${$t('count.open')}`" @click="$emit('correct', row.id)" />
        </td>
      </tr>
    </tbody>
  </v-table>
</template>
