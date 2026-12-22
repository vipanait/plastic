<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '../features/auth/session.ts'
import { useNotice } from '../shared/notice.ts'

const route = useRoute()
const router = useRouter()
const { loadError } = useSession()
const notice = useNotice()
const retrying = ref(false)

async function retry() {
  retrying.value = true
  // force заново проверяет вход и роль для той же страницы.
  await router.replace({ path: route.path, query: route.query, force: true })
  retrying.value = false
}
</script>

<template>
  <v-app>
    <v-main v-if="loadError || retrying" class="center">
      <p v-if="loadError" role="alert">{{ $t(loadError) }}</p>
      <v-btn color="primary" :loading="retrying" @click="retry">{{ $t('common.retry') }}</v-btn>
    </v-main>
    <RouterView v-else-if="route.matched.length" />
    <v-main v-else class="center">
      <v-progress-circular indeterminate color="primary" :aria-label="$t('common.loading')" />
    </v-main>
    <v-snackbar :model-value="notice.current.value !== null" location="bottom" @update:model-value="notice.close">
      {{ notice.current.value && $t(notice.current.value.key) }}
    </v-snackbar>
  </v-app>
</template>

<style scoped>
.center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  min-height: 100dvh;
  padding: 24px;
  text-align: center;
}
</style>
