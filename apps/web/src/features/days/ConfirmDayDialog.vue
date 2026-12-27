<script setup lang="ts">
import type { DayIssue, Locale } from '@plastic/contracts'
import { parseQuantity } from '@plastic/domain'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDay } from '../../shared/dates.ts'
import { useQuantity } from '../../shared/numbers.ts'
import type { Row } from './use-day.ts'

/** Сервер просит подтвердить числа или, если can пусто, сохранять отказался. */
const props = defineProps<{ issues: DayIssue[]; rows: Row[]; canConfirm: boolean; busy: boolean }>()
const open = defineModel<boolean>({ required: true })
defineEmits<{ confirm: []; fix: [] }>()
const { t, locale } = useI18n()
const format = useQuantity()
const number = (text = '') => (text ? format(parseQuantity(text)) : '0')

const items = computed(() => props.issues.map((issue) => {
  const row = props.rows.find((item) => item.product.id === issue.product_id)
  const place = issue.date ? formatDay(issue.date, locale.value as Locale) : issue.column ? `${t(`dayForm.${issue.column}`)} ${number(row?.draft[issue.column])}` : ''
  return { key: `${issue.product_id} ${issue.code} ${issue.column}`, title: row?.product.name ?? '', place, reason: t(`warning.${issue.code}`) }
}))
</script>

<template>
  <v-dialog v-model="open" max-width="480" scrollable :persistent="busy">
    <v-card :title="$t(canConfirm ? 'confirmDay.title' : 'confirmDay.shortageTitle')">
      <v-card-text>
        <p v-if="!canConfirm" class="mb-2">{{ $t('confirmDay.shortageText') }}</p>
        <v-list lines="three">
          <v-list-item v-for="item in items" :key="item.key" :title="item.title" class="px-0">
            <div class="font-weight-medium">{{ item.place }}</div>
            <div>{{ item.reason }}</div>
          </v-list-item>
        </v-list>
      </v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn :disabled="busy" @click="$emit('fix')">{{ $t('confirmDay.fix') }}</v-btn>
        <v-btn v-if="canConfirm" color="primary" variant="flat" :loading="busy" @click="$emit('confirm')">{{ $t('confirmDay.ok') }}</v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
