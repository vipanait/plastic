<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { errorKey } from '../../shared/error-key.ts'
import { useNotice } from '../../shared/notice.ts'
import { useSession } from './session.ts'

const { locale } = useI18n()
const session = useSession()
const notice = useNotice()

const change = (to: 'id' | 'en') => session.changeLocale(to).catch((error) => notice.show(errorKey(error)))
</script>

<template>
  <div role="group" :aria-label="$t('nav.language')" class="switch">
    <button
      v-for="item in ['id', 'en'] as const" :key="item"
      type="button" :aria-pressed="locale === item" @click="change(item)"
    >{{ item.toUpperCase() }}</button>
  </div>
</template>

<style scoped>
.switch {
  display: inline-flex;
  flex: none;
  overflow: hidden;
  border: 1px solid var(--outline);
  border-radius: 23px;
}
button {
  min-width: 48px;
  height: 44px;
  background: #fff;
  color: rgb(var(--v-theme-dark));
  font-size: 14px;
  font-weight: 500;
}
button[aria-pressed='true'] {
  background: rgb(var(--v-theme-soft));
}
button:focus-visible {
  outline-offset: -4px;
}
</style>
