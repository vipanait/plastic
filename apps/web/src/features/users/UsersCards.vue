<script setup lang="ts">
import type { Member } from '@plastic/contracts'
import { mdiPencilOutline } from '@mdi/js'
import { useDisplay } from 'vuetify'
import PersonAvatar from '../../shared/PersonAvatar.vue'
import StatusChip from './StatusChip.vue'
import { displayStatus } from './use-users.ts'

defineProps<{ members: Member[]; selfId: string }>()
defineEmits<{ edit: [member: Member] }>()
const { mobile } = useDisplay()
</script>

<template>
  <!-- Строка целиком — одна кнопка, карандаш только показывает, что её можно открыть. -->
  <v-list lines="two" prepend-gap="12" border rounded="lg" class="py-0" role="group" :aria-label="$t('nav.users')">
    <v-list-item
      v-for="(member, n) in members" :key="member.id" :border="n > 0 ? 't' : false"
      :role="member.id === selfId ? 'none' : 'button'" :tabindex="member.id === selfId ? undefined : 0"
      :onClick="member.id === selfId ? undefined : () => $emit('edit', member)"
    >
      <template #prepend><PersonAvatar :name="member.full_name" /></template>
      <v-list-item-title class="text-title-medium text-wrap text-break">{{ member.full_name }}</v-list-item-title>
      <v-list-item-subtitle>{{ $t(`role.${member.role}`) }}<template v-if="!mobile"> · {{ member.email }}</template></v-list-item-subtitle>
      <template #append>
        <span v-if="member.id === selfId" class="text-body-medium text-medium-emphasis">{{ $t('users.you') }}</span>
        <template v-else>
          <StatusChip v-if="displayStatus(member) !== 'active'" :member="member" />
          <v-icon :icon="mdiPencilOutline" class="ml-3" />
        </template>
      </template>
    </v-list-item>
  </v-list>
</template>
