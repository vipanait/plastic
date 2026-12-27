<script setup lang="ts">
import { useDisplay } from 'vuetify'
import ChartBody from './ChartBody.vue'
import type { ChartView } from './charts.ts'

/** На телефоне — раскрывающийся раздел, на компьютере — карточка. */
defineProps<{
  title: string
  /** Имя графика: по нему запоминается, что он раскрыт. */
  name: string
  /** На компьютере занимает всю ширину. */
  wide?: boolean
  chart: ChartView
}>()
const { mobile } = useDisplay()
</script>

<template>
  <v-expansion-panel v-if="mobile" :value="name" :title="title">
    <v-expansion-panel-text><ChartBody :title="title" :chart="chart"><slot /></ChartBody></v-expansion-panel-text>
  </v-expansion-panel>
  <v-col v-else cols="12" :lg="wide ? 12 : 6">
    <v-card flat border rounded="lg" class="h-100" :title="title">
      <v-card-text><ChartBody :title="title" :chart="chart"><slot /></ChartBody></v-card-text>
    </v-card>
  </v-col>
</template>
