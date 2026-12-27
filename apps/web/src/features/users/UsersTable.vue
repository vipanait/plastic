<script setup lang="ts">
import type { Member, Role } from '@plastic/contracts'
import { mdiLockOpenVariantOutline, mdiLockOutline, mdiPencilOutline } from '@mdi/js'
import PersonAvatar from '../../shared/PersonAvatar.vue'
import StatusChip from './StatusChip.vue'

defineProps<{ members: Member[]; selfId: string; roles: { value: Role; title: string }[] }>()
const emit = defineEmits<{ role: [member: Member, role: Role]; edit: [member: Member]; block: [member: Member] }>()

function choose(member: Member, role: Role) {
  if (role !== member.role) emit('role', member, role)
}
</script>

<template>
  <v-card flat border rounded="lg">
    <v-table>
      <thead>
        <tr>
          <th>{{ $t('field.name') }}</th>
          <th>Email</th>
          <th>{{ $t('field.role') }}</th>
          <th>{{ $t('field.status') }}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        <tr v-for="member in members" :key="member.id">
          <td>
            <div class="d-flex align-center ga-3 py-2">
              <PersonAvatar :name="member.full_name" /><span class="text-break">{{ member.full_name }}</span>
            </div>
          </td>
          <td class="text-break">{{ member.email }}</td>
          <td>
            <template v-if="member.id === selfId">{{ $t(`role.${member.role}`) }}</template>
            <!-- Значение берётся из списка, поэтому при отмене остаётся прежняя роль. -->
            <v-select
              v-else :model-value="member.role" :items="roles" :aria-label="`${$t('field.role')}: ${member.full_name}`"
              variant="outlined" density="compact" hide-details min-width="180" @update:model-value="choose(member, $event)"
            />
          </td>
          <td><StatusChip :member="member" /></td>
          <td class="text-end text-no-wrap">
            <span v-if="member.id === selfId" class="text-medium-emphasis">{{ $t('users.you') }}</span>
            <template v-else>
              <v-btn :icon="mdiPencilOutline" variant="text" :aria-label="$t('users.edit')" @click="emit('edit', member)" />
              <v-btn
                :icon="member.status === 'blocked' ? mdiLockOpenVariantOutline : mdiLockOutline" variant="text"
                :aria-label="$t(member.status === 'blocked' ? 'users.unblock' : 'users.block')" @click="emit('block', member)"
              />
            </template>
          </td>
        </tr>
      </tbody>
    </v-table>
  </v-card>
</template>
