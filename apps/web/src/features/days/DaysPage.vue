<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiCalendar, mdiChevronRight, mdiPencil } from '@mdi/js'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { productParts } from '@plastic/domain'
import { formatDay, formatDayBrief, formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { partNames } from '../../shared/sections.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DayPickerDialog from './DayPickerDialog.vue'
import DayStatusChip from './DayStatusChip.vue'
import { useDays } from './use-days.ts'

const { locale } = useI18n()
const router = useRouter()
const { mobile } = useDisplay()
const { api } = useSession()
const { list, recent, loading, error, load } = useDays(api)
onMounted(load)
// Вкладка могла остаться открытой со вчера: тогда «Сегодня» уже другой день.
whenShown(load)

const today = computed(() => recent.value[0])
const parts = computed(() => productParts.map((part) => ({ title: partNames[part], count: today.value?.filled?.[part] ?? 0 })))
const day = (date: string) => formatDay(date, locale.value as Locale)
/** На телефоне рядом стоит статус, и полная дата не помещается. */
const pastDay = (date: string) => (mobile.value ? formatDayBrief(date, locale.value as Locale, list.value!.today) : day(date))
/** Кто менял день последним. У дней, перенесённых из старых файлов, имени нет. */
const change = (item: (typeof recent.value)[number]) =>
  item.updated_at && item.updated_by ? { name: item.updated_by, time: formatTime(item.updated_at, locale.value as Locale) } : null
const picking = ref(false)
const openDay = (date: string) => router.push(`/days/${date}`)
</script>

<template>
  <v-container max-width="720">
    <h1 v-if="!mobile" class="text-headline-small mb-4">{{ $t('nav.days') }}</h1>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!list || !today" />
    <!-- Не удалось обновить: прежний список остаётся под сообщением. -->
    <template v-if="list && today">
      <v-card color="soft" flat rounded="lg" class="mb-6">
        <v-card-text class="d-flex flex-column ga-4">
          <div>
            <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-1">
              <h2 class="text-title-medium">{{ $t('days.today') }}</h2>
              <DayStatusChip :status="today.status" />
            </div>
            <p class="text-headline-small">{{ day(today.date) }}</p>
          </div>
          <v-row density="comfortable">
            <v-col v-for="part in parts" :key="part.title" cols="6" sm="4">
              <div class="text-body-medium">{{ part.title }}</div>
              <div class="text-title-large">{{ $t('common.items', { n: $n(part.count) }, part.count) }}</div>
            </v-col>
          </v-row>
          <p v-if="change(today)" class="text-body-medium text-break">{{ $t('dayForm.changedBy', change(today)!) }}</p>
          <v-btn color="primary" variant="flat" size="large" min-height="48" :block="mobile" class="align-self-start" :prepend-icon="mdiPencil" @click="openDay(today.date)">
            {{ $t(today.status === 'empty' ? 'days.fill' : 'days.continue') }}
          </v-btn>
        </v-card-text>
      </v-card>

      <div class="d-flex align-center justify-space-between mb-2">
        <h2 class="text-title-large">{{ $t('days.last') }}</h2>
        <v-btn variant="text" color="primary" min-height="48" :prepend-icon="mdiCalendar" @click="picking = true">{{ $t('days.other') }}</v-btn>
      </div>
      <v-list lines="two" prepend-gap="12" border rounded="lg" class="py-0">
        <v-list-item v-for="(item, n) in recent.slice(1)" :key="item.date" :to="`/days/${item.date}`" :border="n > 0 ? 't' : false">
          <v-list-item-title class="text-title-medium text-wrap">{{ pastDay(item.date) }}</v-list-item-title>
          <!-- Не VListItemSubtitle: он обрезает длинное имя вместе со временем. -->
          <div v-if="item.filled" class="text-body-medium text-medium-emphasis">{{ $t('days.filled', item.filled) }}</div>
          <div v-if="change(item)" class="text-body-medium text-medium-emphasis text-break">{{ change(item)!.name }}, {{ change(item)!.time }}</div>
          <template #append><DayStatusChip :status="item.status" /><v-icon :icon="mdiChevronRight" class="ml-2" /></template>
        </v-list-item>
      </v-list>
      <DayPickerDialog v-if="picking" v-model="picking" :today="list.today" :first-open="list.first_open" @pick="openDay" />
    </template>
  </v-container>
</template>
