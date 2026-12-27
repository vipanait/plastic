<script setup lang="ts">
import ConveyorImage from '../../shared/ConveyorImage.vue'
import GoogleButton from './GoogleButton.vue'
import LanguageSwitch from './LanguageSwitch.vue'
import { useSession } from './session.ts'

const { signInFailed } = useSession()
</script>

<template>
  <v-app-bar flat>
    <template #append><LanguageSwitch /></template>
  </v-app-bar>
  <v-main>
    <v-container max-width="480">
      <v-card flat border rounded="lg">
        <v-sheet color="soft" class="pa-8"><ConveyorImage /></v-sheet>
        <v-card-item>
          <v-card-title tag="h1">{{ $t('app.name') }}</v-card-title>
          <v-card-subtitle>{{ $t('login.text') }}</v-card-subtitle>
        </v-card-item>
        <v-card-text>
          <v-alert v-if="signInFailed" type="error" variant="tonal" class="mb-4">{{ $t('login.failed') }}</v-alert>
          <GoogleButton>{{ $t('login.google') }}</GoogleButton>
          <p class="mt-4 text-medium-emphasis">{{ $t('login.restricted') }}</p>
          <RouterLink to="/privacy" class="d-inline-block mt-2 text-primary">{{ $t('privacy.title') }}</RouterLink>
        </v-card-text>
      </v-card>
    </v-container>
  </v-main>
</template>
