<script setup lang="ts">
import type { Role } from '@plastic/contracts'
import { mdiAccountCircleOutline, mdiAccountMultipleOutline, mdiCalendarEdit, mdiClose, mdiFileChartOutline, mdiLogout, mdiPackageVariantClosed } from '@mdi/js'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useDisplay } from 'vuetify'
import LanguageSwitch from '../features/auth/LanguageSwitch.vue'
import { useSession } from '../features/auth/session.ts'
import PersonAvatar from '../shared/PersonAvatar.vue'

const route = useRoute()
const { mobile } = useDisplay()
const { me, signOut } = useSession()

const pages: { to: string; icon: string; title: string; roles: Role[] }[] = [
  { to: '/reports', icon: mdiFileChartOutline, title: 'nav.report', roles: ['admin'] },
  { to: '/days', icon: mdiCalendarEdit, title: 'nav.days', roles: ['admin'] },
  { to: '/products', icon: mdiPackageVariantClosed, title: 'nav.products', roles: ['admin'] },
  { to: '/users', icon: mdiAccountMultipleOutline, title: 'nav.users', roles: ['admin'] },
]
const items = computed(() => pages.filter((page) => me.value && page.roles.includes(me.value.role)))
/** У работника одна страница, меню ему не нужно. */
const hasMenu = computed(() => items.value.length > 0)
const drawer = ref(!mobile.value)
const closeOnPhone = () => { if (mobile.value) drawer.value = false }
</script>

<template>
  <v-app-bar :color="mobile ? 'primary' : undefined" :flat="!mobile" border="b">
    <template v-if="hasMenu && mobile" #prepend>
      <v-app-bar-nav-icon :aria-label="$t('nav.menu')" @click="drawer = true" />
    </template>
    <v-app-bar-title>{{ $t(mobile && route.meta.title ? route.meta.title : 'app.short') }}</v-app-bar-title>
    <template #append>
      <template v-if="!mobile">
        <LanguageSwitch />
        <PersonAvatar :name="me?.full_name ?? ''" class="ml-4 mr-2" />
        <span class="text-truncate">{{ me?.full_name }}</span>
      </template>
      <v-btn v-if="!mobile" :icon="mdiLogout" :aria-label="$t('nav.signOut')" @click="signOut" />
      <v-menu v-else-if="!hasMenu" :close-on-content-click="false">
        <template #activator="{ props: menu }">
          <v-btn v-bind="menu" :icon="mdiAccountCircleOutline" :aria-label="$t('nav.account')" />
        </template>
        <v-list>
          <v-list-item :title="me?.full_name" />
          <v-list-item><LanguageSwitch /></v-list-item>
          <v-list-item><v-btn block variant="tonal" :prepend-icon="mdiLogout" @click="signOut">{{ $t('nav.signOut') }}</v-btn></v-list-item>
        </v-list>
      </v-menu>
    </template>
  </v-app-bar>

  <v-navigation-drawer v-if="hasMenu" v-model="drawer" tag="nav" :aria-label="$t('nav.mainMenu')">
    <template v-if="mobile" #prepend>
      <v-toolbar :title="$t('app.short')" color="transparent">
        <v-btn :icon="mdiClose" :aria-label="$t('nav.closeMenu')" @click="drawer = false" />
      </v-toolbar>
    </template>
    <v-list nav color="primary">
      <v-list-item
        v-for="item in items" :key="item.to" :to="item.to" :prepend-icon="item.icon" :title="$t(item.title)"
        @click="closeOnPhone"
      />
    </v-list>
    <template v-if="mobile" #append>
      <div class="px-4"><LanguageSwitch /></div>
      <v-list-item :title="me?.full_name" class="py-4">
        <template #prepend><PersonAvatar :name="me?.full_name ?? ''" /></template>
        <template #append><v-btn :icon="mdiLogout" variant="text" :aria-label="$t('nav.signOut')" @click="signOut" /></template>
      </v-list-item>
    </template>
  </v-navigation-drawer>

  <v-main>
    <slot />
  </v-main>
</template>
