<script setup lang="ts">
import { mdiGoogle } from '@mdi/js'
import { useSession } from './session.ts'

const props = defineProps<{ otherAccount?: boolean }>()
const session = useSession()
</script>

<template>
  <v-btn
    block size="large" min-height="48" color="primary" variant="flat" :prepend-icon="mdiGoogle"
    @click="session.signIn({ otherAccount: props.otherAccount })"
  >
    <slot />
  </v-btn>
</template>
