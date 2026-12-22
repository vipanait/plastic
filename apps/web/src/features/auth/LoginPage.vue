<script setup lang="ts">
import ConveyorImage from '../../shared/ConveyorImage.vue'
import GoogleButton from './GoogleButton.vue'
import LanguageSwitch from './LanguageSwitch.vue'
import { useSession } from './session.ts'

const { signInFailed } = useSession()
</script>

<template>
  <v-main class="login">
    <div class="picture"><ConveyorImage /></div>
    <LanguageSwitch class="language" />
    <div class="content">
      <h1>{{ $t('app.name') }}</h1>
      <p class="muted">{{ $t('login.text') }}</p>
      <p v-if="signInFailed" role="alert" class="text-error">{{ $t('login.failed') }}</p>
      <GoogleButton>{{ $t('login.google') }}</GoogleButton>
      <p class="muted small">{{ $t('login.restricted') }}</p>
    </div>
  </v-main>
</template>

<style scoped>
.login {
  position: relative;
  min-height: 100dvh;
}
.picture {
  padding: 84px 32px 48px;
  background: rgb(var(--v-theme-soft));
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
  padding: 40px 24px 24px;
}
h1 {
  font-size: 34px;
  font-weight: 500;
  line-height: 1.15;
}
.small {
  font-size: 15px;
}

@media (min-width: 960px) {
  .login {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
  }
  .picture {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: 48px;
  }
  .picture > * {
    max-width: 480px;
  }
  .language {
    top: 32px;
    right: 32px;
  }
  .content {
    gap: 24px;
    width: 100%;
    max-width: 428px;
    margin: 0 auto;
  }
  h1 {
    font-size: 40px;
  }
}
</style>
