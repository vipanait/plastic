<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '../features/auth/session.ts'
import LoadError from '../shared/LoadError.vue'
import LoadingState from '../shared/LoadingState.vue'
import { useNotice } from '../shared/notice.ts'
import AppShell from './AppShell.vue'

const route = useRoute()
const router = useRouter()
const { loadError, me } = useSession()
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
    <v-main v-if="loadError || retrying">
      <LoadError :text="loadError" :busy="retrying" @retry="retry" />
    </v-main>
    <RouterView v-else-if="route.meta.public" />
    <AppShell v-else-if="me"><RouterView :key="route.path" /></AppShell>
    <v-main v-else><LoadingState /></v-main>
    <v-snackbar :model-value="notice.current.value !== null" @update:model-value="notice.close">
      {{ notice.current.value && $t(notice.current.value.key, notice.current.value.values) }}
    </v-snackbar>
  </v-app>
</template>
