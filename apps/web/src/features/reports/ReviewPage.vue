<script setup lang="ts">
import type { Locale, Review } from '@plastic/contracts'
import { mdiArrowLeft, mdiChevronRight } from '@mdi/js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDayBrief, formatPeriod } from '../../shared/dates.ts'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { partNames } from '../../shared/sections.ts'
import { useKept } from '../../shared/use-kept.ts'
import { useReportView } from './report-view.ts'
import ReviewChanges from './ReviewChanges.vue'

/** Списки за блоком «Perlu ditinjau»: дни без полных записей и необычные операции. */
const props = defineProps<{ from: string; to: string; review: Review | null; error: string | null; loading: boolean }>()
defineEmits<{ retry: [] }>()
const { locale } = useI18n()
const { linkTo, periodLink } = useReportView()

const SHORT = 10
const all = useKept('reviewDays', false)
const days = computed(() => (all.value ? props.review?.days : props.review?.days.slice(0, SHORT)) ?? [])
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div>
      <v-btn variant="text" color="primary" class="mb-2 ms-n2" :prepend-icon="mdiArrowLeft" :active="false" :to="linkTo({ view: 'overview', reason: undefined, product: undefined })">{{ $t('report.overview') }}</v-btn>
      <h2 class="text-title-large">{{ $t('review.title') }}</h2>
      <p class="text-body-medium text-medium-emphasis">{{ formatPeriod(from, to, locale as Locale) }}</p>
    </div>
    <v-card flat border rounded="lg">
      <v-card-item><v-card-title tag="h3" class="text-wrap my-0">{{ $t('review.days') }}<template v-if="review"> ({{ review.days.length }})</template></v-card-title></v-card-item>
      <v-card-text v-if="error"><LoadError :text="error" :busy="loading" @retry="$emit('retry')" /></v-card-text>
      <LoadingState v-else-if="!review" />
      <v-card-text v-if="review?.days.length === 0">{{ $t('review.noDays') }}</v-card-text>
      <template v-if="days.length > 0">
        <v-card-text class="pt-0 pb-2 text-medium-emphasis">{{ $t('review.daysNote') }}</v-card-text>
        <v-list class="pt-0">
          <v-list-item
            v-for="day in days" :key="day.date" :to="periodLink({ from: day.date, to: day.date }, { product: undefined })" :active="false" min-height="48" :append-icon="mdiChevronRight"
            :title="formatDayBrief(day.date, locale as Locale, to)" :subtitle="day.status === 'empty' ? $t('review.empty') : day.stages.length > 0 ? $t('review.stages', { parts: day.stages.map((stage) => $t(`stage.${stage}`)).join(', ') }) : $t('review.missing', { parts: day.missing.map((part) => partNames[part]).join(', ') })"
          />
        </v-list>
        <v-card-actions v-if="review!.days.length > SHORT">
          <v-btn color="primary" @click="all = !all">{{ $t(all ? 'stock.viewLess' : 'stock.viewAll') }}</v-btn>
        </v-card-actions>
      </template>
    </v-card>
    <!-- По ссылке сюда прокручивают, когда список дней уже на месте: иначе он сдвинул бы изменения вниз. -->
    <ReviewChanges :id="review || error ? 'changes' : undefined" :from="from" :to="to" />
  </div>
</template>
