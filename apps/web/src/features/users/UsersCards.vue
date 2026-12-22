<script setup lang="ts">
import type { Member } from '@plastic/contracts'
import { mdiPencilOutline } from '@mdi/js'
import PersonAvatar from '../../shared/PersonAvatar.vue'
import StatusChip from './StatusChip.vue'
import { displayStatus } from './use-users.ts'

defineProps<{ members: Member[]; selfId: string }>()
defineEmits<{ edit: [member: Member] }>()
</script>

<template>
  <v-list lines="two">
    <v-list-item
      v-for="member in members" :key="member.id" :title="member.full_name" :subtitle="$t(`role.${member.role}`)" class="px-0"
    >
      <template #prepend><PersonAvatar :name="member.full_name" /></template>
      <template #append>
        <span v-if="member.id === selfId" class="text-medium-emphasis">{{ $t('users.you') }}</span>
        <template v-else>
          <StatusChip v-if="displayStatus(member) !== 'active'" :member="member" />
          <v-btn :icon="mdiPencilOutline" variant="text" :aria-label="$t('users.edit')" @click="$emit('edit', member)" />
        </template>
      </template>
    </v-list-item>
  </v-list>
</template>
