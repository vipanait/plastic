<script setup lang="ts">
import { mdiLockOutline } from '@mdi/js'
import GoogleButton from './GoogleButton.vue'
import LanguageSwitch from './LanguageSwitch.vue'
</script>

<template>
  <v-app-bar flat>
    <template #append><LanguageSwitch /></template>
  </v-app-bar>
  <v-main>
    <v-empty-state :icon="mdiLockOutline" :text="$t('denied.text')">
      <template #title><h1 class="text-headline-small">{{ $t('denied.title') }}</h1></template>
      <template #actions><GoogleButton other-account>{{ $t('denied.other') }}</GoogleButton></template>
    </v-empty-state>
  </v-main>
</template>
