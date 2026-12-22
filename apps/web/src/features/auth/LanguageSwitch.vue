<script setup lang="ts">
import type { Locale } from '@plastic/contracts'
import { useI18n } from 'vue-i18n'
import { errorKey } from '../../shared/error-key.ts'
import { useNotice } from '../../shared/notice.ts'
import { useSession } from './session.ts'

const { locale } = useI18n()
const session = useSession()
const notice = useNotice()

// Список вариантов задан ниже, других значений переключатель не даёт.
const change = (to: string) => session.changeLocale(to as Locale).catch((error) => notice.show(errorKey(error)))
</script>

<template>
  <v-btn-toggle
    :model-value="locale" mandatory variant="outlined" divided color="primary" density="comfortable"
    role="group" :aria-label="$t('nav.language')" @update:model-value="change"
  >
    <v-btn value="id" :aria-pressed="locale === 'id'">ID</v-btn>
    <v-btn value="en" :aria-pressed="locale === 'en'">EN</v-btn>
  </v-btn-toggle>
</template>
