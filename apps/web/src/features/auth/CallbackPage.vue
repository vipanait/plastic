<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LoadingState from '../../shared/LoadingState.vue'
import { useSession } from './session.ts'

const route = useRoute()
const router = useRouter()
const session = useSession()

onMounted(async () => {
  // Supabase кладёт ошибку то в query, то в hash.
  const params = new URLSearchParams(route.hash.slice(1))
  for (const [name, value] of Object.entries(route.query)) params.set(name, String(value))
  await router.replace(await session.finishSignIn(params))
})
</script>

<template>
  <v-main><LoadingState /></v-main>
</template>
