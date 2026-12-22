<script setup lang="ts">
import LanguageSwitch from '../auth/LanguageSwitch.vue'

const sections = ['data', 'use', 'keep', 'rights'] as const
</script>

<template>
  <v-app-bar flat>
    <v-btn to="/" variant="text">{{ $t('privacy.back') }}</v-btn>
    <template #append><LanguageSwitch /></template>
  </v-app-bar>
  <v-main>
    <v-container max-width="720">
      <h1 class="text-headline-medium">{{ $t('privacy.title') }}</h1>
      <p class="mb-4 text-medium-emphasis">{{ $t('privacy.updated') }}</p>
      <p>{{ $t('privacy.intro') }}</p>
      <section v-for="section in sections" :key="section" class="mt-6">
        <h2 class="mb-1 text-title-large">{{ $t(`privacy.${section}Title`) }}</h2>
        <p>{{ $t(`privacy.${section}Text`) }}</p>
      </section>
    </v-container>
  </v-main>
</template>
