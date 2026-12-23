<script setup lang="ts">
import type { DayReport } from '@plastic/contracts'
import { useQuantity } from '../../shared/numbers.ts'

defineProps<{ rows: DayReport['processing'] }>()
const format = useQuantity()
</script>

<template>
  <v-table>
    <thead>
      <tr>
        <th>{{ $t('report.line') }}</th>
        <th class="text-end">{{ $t('report.taken') }}</th>
        <th class="text-end">{{ $t('report.produced') }}</th>
        <th class="text-end">{{ $t('report.loss') }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.line">
        <td>{{ $t(`line.${row.line}`) }}</td>
        <td class="text-end">{{ format(row.taken) }}</td>
        <td class="text-end">{{ format(row.produced) }}</td>
        <td class="text-end">{{ format(row.loss) }}<template v-if="row.percent !== null"> ({{ format(row.percent) }}%)</template></td>
      </tr>
    </tbody>
  </v-table>
</template>
