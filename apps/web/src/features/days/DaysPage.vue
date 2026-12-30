<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiCalendar, mdiChevronRight, mdiPencil } from '@mdi/js'
import { dayStages, isClosed } from '@plastic/domain'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { formatDay, formatDayBrief, formatTime } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import DayPickerDialog from './DayPickerDialog.vue'
import DayStatusChip from './DayStatusChip.vue'
import StageChip from './StageChip.vue'
import { closedCount, dayToFinish } from './stages.ts'
import { useDays } from './use-days.ts'

const { locale } = useI18n()
const router = useRouter()
const { mobile, lgAndUp } = useDisplay()
const { api } = useSession()
const { list, recent, loading, error, load } = useDays(api)
onMounted(load)
// Вкладка могла остаться открытой со вчера: тогда «Сегодня» уже другой день.
whenShown(load)

type Listed = (typeof recent.value)[number]
const first = computed(() => dayToFinish(recent.value))
/** Какие участки ещё не закончены: у каждого свой человек. */
const open = computed(() => dayStages.filter((stage) => first.value && !isClosed(first.value.stages[stage].status)))
/** День заполнен, но ни отметок, ни автора у него нет: его перенесли из Excel. */
const isOld = (item: Listed) => item.status === 'full' && !item.updated_by && closedCount(item.stages) === 0
const isToday = computed(() => first.value?.date === list.value?.today)
const day = (date: string) => formatDay(date, locale.value as Locale)
const brief = (date: string) => formatDayBrief(date, locale.value as Locale, list.value!.today)
/** Кто менял день последним. У дней, перенесённых из старых файлов, имени нет. */
const change = (item: Listed) =>
  item.updated_at && item.updated_by ? { name: item.updated_by, time: formatTime(item.updated_at, locale.value as Locale) } : null
const picking = ref(false)
const openDay = (date: string) => router.push(`/days/${date}`)
</script>

<template>
  <v-container :max-width="lgAndUp ? 1120 : 720">
    <h1 v-if="!mobile" class="text-headline-small mb-4">{{ $t('nav.days') }}</h1>
    <LoadError v-if="error" :text="error" :busy="loading" @retry="load" />
    <LoadingState v-else-if="!list || !first" />
    <!-- Не удалось обновить: прежний список остаётся под сообщением. -->
    <template v-if="list && first">
      <v-card color="soft" flat rounded="lg" class="mb-6">
        <v-card-text class="d-flex flex-column ga-4">
          <div>
            <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-1">
              <h2 class="text-title-medium">{{ $t(isToday ? 'days.today' : 'stages.toFinish') }}</h2>
              <DayStatusChip :status="first.status" />
            </div>
            <p class="text-headline-small">{{ day(first.date) }}</p>
            <p class="text-body-medium">{{ $t('stages.ready', { n: closedCount(first.stages), total: dayStages.length }) }}</p>
          </div>
          <div v-if="open.length > 0 && !isOld(first)">
            <p class="text-body-medium mb-2">{{ $t('stages.left') }}</p>
            <div class="d-flex flex-wrap ga-2"><v-chip v-for="stage in open" :key="stage" :to="`/days/${first.date}/${stage}`" variant="outlined">{{ $t(`stageShort.${stage}`) }}</v-chip></div>
          </div>
          <p v-if="change(first)" class="text-body-medium text-break">{{ $t('dayForm.changedBy', change(first)!) }}</p>
          <div class="d-flex flex-wrap ga-2">
            <v-btn color="primary" variant="flat" size="large" min-height="48" :block="mobile" :prepend-icon="mdiPencil" @click="openDay(first.date)">
              {{ $t(first.status === 'empty' ? 'days.fill' : 'days.continue') }}
            </v-btn>
            <v-btn v-if="!isToday" variant="text" color="primary" min-height="48" :block="mobile" @click="openDay(list.today)">{{ $t('stages.open') }}</v-btn>
          </div>
        </v-card-text>
      </v-card>

      <div class="d-flex align-center justify-space-between mb-2">
        <h2 class="text-title-large">{{ $t('stages.board') }}</h2>
        <v-btn variant="text" color="primary" min-height="48" :prepend-icon="mdiCalendar" @click="picking = true">{{ $t('days.other') }}</v-btn>
      </div>
      <v-card v-if="lgAndUp" flat border rounded="lg">
        <v-table>
          <thead>
            <tr>
              <th>{{ $t('stages.day') }}</th>
              <th v-for="stage in dayStages" :key="stage" class="px-2">{{ $t(`stageShort.${stage}`) }}</th>
              <th class="px-2">{{ $t('dayStatus.title') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in recent" :key="item.date">
              <td><RouterLink :to="`/days/${item.date}`" class="text-primary">{{ brief(item.date) }}</RouterLink></td>
              <td v-for="stage in dayStages" :key="stage" class="px-2">
                <RouterLink :to="`/days/${item.date}/${stage}`" class="text-decoration-none text-high-emphasis" :aria-label="`${brief(item.date)}, ${$t(`stage.${stage}`)}: ${$t(`stageStatus.${item.stages[stage].status}`)}`"><StageChip :status="item.stages[stage].status" /></RouterLink>
              </td>
              <td class="px-2"><DayStatusChip :status="item.status" /><div v-if="isOld(item)" class="text-body-small text-medium-emphasis">{{ $t('stages.oldData') }}</div></td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
      <v-list v-else lines="two" border rounded="lg" class="py-0">
        <v-list-item v-for="(item, n) in recent" :key="item.date" :to="`/days/${item.date}`" :border="n > 0 ? 't' : false">
          <v-list-item-title class="text-title-medium text-wrap">{{ brief(item.date) }}</v-list-item-title>
          <!-- Не VListItemSubtitle: он обрезает длинное имя вместе со временем. -->
          <div v-if="isOld(item)" class="text-body-medium text-medium-emphasis">{{ $t('stages.oldData') }}</div>
          <div v-if="closedCount(item.stages) > 0" class="text-body-medium text-medium-emphasis">{{ $t('stages.ready', { n: closedCount(item.stages), total: dayStages.length }) }}</div>
          <div v-else-if="item.filled" class="text-body-medium text-medium-emphasis">{{ $t('days.filled', item.filled) }}</div>
          <div v-if="change(item)" class="text-body-medium text-medium-emphasis text-break">{{ change(item)!.name }}, {{ change(item)!.time }}</div>
          <template #append><DayStatusChip :status="item.status" /><v-icon :icon="mdiChevronRight" class="ml-2" /></template>
        </v-list-item>
      </v-list>
      <DayPickerDialog v-if="picking" v-model="picking" :today="list.today" :first-open="list.first_open" @pick="openDay" />
    </template>
  </v-container>
</template>
