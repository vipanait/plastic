<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiCalendar } from '@mdi/js'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { formatDay, formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DayPickerDialog from './DayPickerDialog.vue'
import DayStatusChip from './DayStatusChip.vue'
import { useDays } from './use-days.ts'

const { t, locale } = useI18n()
const router = useRouter()
const { mobile } = useDisplay()
const { api } = useSession()
const { list, recent, loading, error, load } = useDays(api)
onMounted(load)
// Вкладка могла остаться открытой со вчера: тогда «Сегодня» уже другой день.
whenShown(load)

const today = computed(() => recent.value[0])
const day = (date: string) => formatDay(date, locale.value as Locale)
/** Кто менял день последним. У дня без имени числа из Excel. */
const changed = (item: (typeof recent.value)[number]) =>
  item.updated_at === undefined ? '' : item.updated_by ? `${item.updated_by}, ${formatTime(item.updated_at, locale.value as Locale)}` : t('days.imported')
const picking = ref(false)
const openDay = (date: string) => router.push(`/days/${date}`)
</script>

<template>
  <v-container max-width="720" class="mx-0">
    <h1 v-if="!mobile" class="text-headline-medium mb-4">{{ $t('nav.days') }}</h1>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!list || !today" />
    <template v-else>
      <v-card variant="tonal" color="primary" :title="$t('days.today')" :subtitle="day(today.date)" class="mb-6">
        <template #append><DayStatusChip :status="today.status" /></template>
        <v-card-text v-if="changed(today)">{{ changed(today) }}</v-card-text>
        <template #actions>
          <v-btn color="primary" variant="flat" size="large" :block="mobile" @click="openDay(today.date)">
            {{ $t(today.status === 'empty' ? 'days.fill' : 'days.continue') }}
          </v-btn>
        </template>
      </v-card>

      <div class="d-flex align-center justify-space-between">
        <h2 class="text-title-large">{{ $t('days.last') }}</h2>
        <v-btn variant="text" color="primary" :prepend-icon="mdiCalendar" @click="picking = true">{{ $t('days.other') }}</v-btn>
      </div>
      <v-list lines="two">
        <v-list-item
          v-for="item in recent.slice(1)" :key="item.date" :to="`/days/${item.date}`" :title="day(item.date)" :subtitle="changed(item)" class="px-0"
        >
          <template #append><DayStatusChip :status="item.status" /></template>
        </v-list-item>
      </v-list>
      <DayPickerDialog v-if="picking" v-model="picking" :today="list.today" :first-open="list.first_open" @pick="openDay" />
    </template>
  </v-container>
</template>
