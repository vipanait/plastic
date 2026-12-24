<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiCalendar, mdiPencil } from '@mdi/js'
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

const { locale, t } = useI18n()
const router = useRouter()
const { mobile } = useDisplay()
const { api } = useSession()
const { list, recent, loading, error, load } = useDays(api)
onMounted(load)
// Вкладка могла остаться открытой со вчера: тогда «Сегодня» уже другой день.
whenShown(load)

const today = computed(() => recent.value[0])
const day = (date: string) => formatDay(date, locale.value as Locale)
/** Кто менял день последним. У дней, перенесённых из старых файлов, имени нет. */
const changed = (item: (typeof recent.value)[number]) =>
  item.updated_at && item.updated_by ? `${item.updated_by}, ${formatTime(item.updated_at, locale.value as Locale)}` : ''
const filled = (item: (typeof recent.value)[number]) => (item.filled ? t('days.filled', item.filled) : '')
const picking = ref(false)
const openDay = (date: string) => router.push(`/days/${date}`)
</script>

<template>
  <v-container max-width="720" class="mx-0">
    <h1 v-if="!mobile" class="text-headline-medium mb-4">{{ $t('nav.days') }}</h1>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!list || !today" />
    <template v-else>
      <v-card variant="outlined" class="mb-6">
        <v-card-text class="d-flex flex-wrap align-center ga-4 pa-5">
          <div class="flex-grow-1">
            <div class="d-flex align-center ga-3 mb-1">
              <h2 class="text-title-large">{{ $t('days.today') }}</h2>
              <DayStatusChip :status="today.status" />
            </div>
            <p class="text-body-large">{{ day(today.date) }}</p>
            <p v-if="filled(today)" class="text-body-medium">{{ filled(today) }}</p>
            <p v-if="changed(today)" class="text-body-medium text-medium-emphasis">{{ changed(today) }}</p>
          </div>
          <v-btn color="primary" variant="flat" size="large" :block="mobile" :prepend-icon="mdiPencil" @click="openDay(today.date)">
            {{ $t(today.status === 'empty' ? 'days.fill' : 'days.continue') }}
          </v-btn>
        </v-card-text>
      </v-card>

      <div class="d-flex align-center justify-space-between">
        <h2 class="text-title-large">{{ $t('days.last') }}</h2>
        <v-btn variant="text" color="primary" :prepend-icon="mdiCalendar" @click="picking = true">{{ $t('days.other') }}</v-btn>
      </div>
      <v-list lines="three">
        <v-list-item v-for="item in recent.slice(1)" :key="item.date" :to="`/days/${item.date}`" :title="day(item.date)" class="px-0">
          <v-list-item-subtitle v-if="filled(item)">{{ filled(item) }}</v-list-item-subtitle>
          <v-list-item-subtitle v-if="changed(item)">{{ changed(item) }}</v-list-item-subtitle>
          <template #append><DayStatusChip :status="item.status" /></template>
        </v-list-item>
      </v-list>
      <DayPickerDialog v-if="picking" v-model="picking" :today="list.today" :first-open="list.first_open" @pick="openDay" />
    </template>
  </v-container>
</template>
