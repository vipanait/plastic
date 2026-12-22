<script setup lang="ts">
import { mdiLockOutline } from '@mdi/js'
import GoogleButton from './GoogleButton.vue'
import LanguageSwitch from './LanguageSwitch.vue'
</script>

<template>
  <v-main class="denied">
    <LanguageSwitch class="language" />
    <div class="content">
      <span class="icon"><v-icon :icon="mdiLockOutline" size="36" /></span>
      <h1>{{ $t('denied.title') }}</h1>
      <p class="muted">{{ $t('denied.text') }}</p>
      <GoogleButton other-account>{{ $t('denied.other') }}</GoogleButton>
    </div>
  </v-main>
</template>

<style scoped>
.denied {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100dvh;
}
.language {
  position: absolute;
  top: 16px;
  right: 16px;
}
.content {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  max-width: 468px;
  padding: 76px 24px 24px;
}
.icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background: #fff0cc;
  color: #6b4a00;
}
h1 {
  font-size: 30px;
  font-weight: 500;
  line-height: 1.2;
}
</style>
