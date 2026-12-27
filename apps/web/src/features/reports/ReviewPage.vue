<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { mdiArrowLeft, mdiChevronRight } from '@mdi/js'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDayBrief, formatPeriod } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useLoad } from '../../shared/use-load.ts'
import { whenShown } from '../../shared/when-shown.ts'
import { useSession } from '../auth/session.ts'
import { useReportView } from './report-view.ts'
import ReviewChanges from './ReviewChanges.vue'

/** Списки за блоком «Perlu ditinjau»: дни без полных записей и необычные операции. */
const props = defineProps<{ from: string; to: string }>()
const { api } = useSession()
const { locale } = useI18n()
const { linkTo, periodLink } = useReportView()
const { data, error, loading, load, reload } = useLoad(() => api.reportReview(props.from, props.to))
watch(() => [props.from, props.to].join(), reload, { immediate: true })
whenShown(load)

const SHORT = 10
const all = ref(false)
const days = computed(() => (all.value ? data.value?.days : data.value?.days.slice(0, SHORT)) ?? [])
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div>
      <v-btn variant="text" color="primary" class="mb-2 ms-n2" :prepend-icon="mdiArrowLeft" :active="false" :to="linkTo({ view: 'overview', reason: undefined, product: undefined })">{{ $t('report.overview') }}</v-btn>
      <h2 class="text-title-large">{{ $t('review.title') }}</h2>
      <p class="text-body-medium text-medium-emphasis">{{ formatPeriod(from, to, locale as Locale) }}</p>
    </div>
    <v-card flat border rounded="lg">
      <v-card-item><v-card-title tag="h3" class="text-wrap my-0">{{ $t('review.days') }}<template v-if="data"> ({{ data.days.length }})</template></v-card-title></v-card-item>
      <v-card-text v-if="error"><LoadError :text="error" :busy="loading" @retry="load" /></v-card-text>
      <LoadingState v-else-if="!data" />
      <v-card-text v-if="data?.days.length === 0">{{ $t('review.noDays') }}</v-card-text>
      <template v-if="days.length > 0">
        <v-card-text class="pt-0 pb-2 text-medium-emphasis">{{ $t('review.daysNote') }}</v-card-text>
        <v-list class="pt-0">
          <v-list-item
            v-for="day in days" :key="day.date" :to="periodLink({ from: day.date, to: day.date }, { product: undefined })" :active="false" min-height="48" :append-icon="mdiChevronRight"
            :title="formatDayBrief(day.date, locale as Locale, to)" :subtitle="$t(`review.${day.status}`)"
          />
        </v-list>
        <v-card-actions v-if="data!.days.length > SHORT">
          <v-btn color="primary" @click="all = !all">{{ $t(all ? 'stock.viewLess' : 'stock.viewAll') }}</v-btn>
        </v-card-actions>
      </template>
    </v-card>
    <ReviewChanges :from="from" :to="to" />
  </div>
</template>
