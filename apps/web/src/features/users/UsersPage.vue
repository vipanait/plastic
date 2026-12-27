<script setup lang="ts">
import type { Member, Role } from '@plastic/contracts'
import { mdiMagnify, mdiPlus } from '@mdi/js'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import LoadError from '../../shared/LoadError.vue'
import LoadingState from '../../shared/LoadingState.vue'
import { useNotice } from '../../shared/notice.ts'
import { returnFocus } from '../../shared/return-focus.ts'
import { useSession } from '../auth/session.ts'
import ConfirmDialog from '../../shared/ConfirmDialog.vue'
import UserFormDialog from './UserFormDialog.vue'
import UsersCards from './UsersCards.vue'
import UsersTable from './UsersTable.vue'
import { type MemberChange, useUsers } from './use-users.ts'

const { t } = useI18n()
/** Уже 1145 px рядом с меню таблице тесно: имена и email рвутся посреди слова. */
const { mobile, lgAndUp } = useDisplay()
const { api, me } = useSession()
const notice = useNotice()
const users = useUsers(api)
const { members, filtered, query, roleFilter, loading, busy, error } = users
onMounted(users.load)

const roles = computed(() => (['worker', 'admin'] as const).map((value) => ({ value, title: t(`role.${value}`) })))
const roleOptions = computed(() => [{ value: null, title: t('users.allRoles') }, ...roles.value])
const selfId = computed(() => me.value?.id ?? '')

function reset() {
  query.value = ''
  roleFilter.value = null
}

const formOpen = ref(false)
const editedId = ref<string | null>(null)
// Берём из списка, чтобы форма видела свежую версию записи.
const edited = computed(() => members.value.find((member) => member.id === editedId.value) ?? null)
function openForm(member: Member | null) {
  editedId.value = member?.id ?? null
  formOpen.value = true
}
function saved(toast: string) {
  formOpen.value = false
  notice.show(toast)
}

const confirmOpen = ref(false)
returnFocus(formOpen, confirmOpen)
const pending = ref<{ member: Member; change: MemberChange; toast: string } | null>(null)
const question = computed(() => {
  if (!pending.value) return { title: '', text: '', action: '', color: 'primary' }
  const { member, change } = pending.value
  if (change.role) {
    return {
      title: t('roleDialog.title'),
      subtitle: `${member.full_name}: ${t(`role.${member.role}`)} → ${t(`role.${change.role}`)}`,
      text: t(`roleDialog.${change.role}`), action: t('roleDialog.confirm'), color: 'primary',
    }
  }
  const kind = change.status === 'blocked' ? 'block' : 'unblock'
  return {
    title: t(`blockDialog.${kind}Title`, { name: member.full_name }), text: t(`blockDialog.${kind}Text`),
    action: t(`users.${kind}`), color: kind === 'block' ? 'error' : 'primary',
  }
})
function ask(member: Member, change: MemberChange, toast: string) {
  formOpen.value = false
  pending.value = { member, change, toast }
  confirmOpen.value = true
}
const askRole = (member: Member, role: Role) => ask(member, { role }, 'toast.roleChanged')
const askBlock = (member: Member) =>
  member.status === 'blocked' ? ask(member, { status: 'active' }, 'toast.unblocked') : ask(member, { status: 'blocked' }, 'toast.blocked')

async function confirm() {
  if (!pending.value) return
  const { member, change, toast } = pending.value
  try {
    if (!(await users.update(member, change))) return
    notice.show(toast)
  } catch (cause) {
    notice.fail(cause)
  }
  confirmOpen.value = false
}
</script>

<template>
  <v-container>
    <div v-if="!mobile" class="d-flex align-center justify-space-between mb-4">
      <h1 class="text-headline-small">{{ $t('nav.users') }}</h1>
      <v-btn color="primary" variant="flat" :prepend-icon="mdiPlus" @click="openForm(null)">{{ $t('users.add') }}</v-btn>
    </div>

    <LoadError v-if="error" :text="error" :busy="loading" @retry="users.load" />
    <LoadingState v-else-if="loading && members.length === 0" />
    <!-- Не удалось обновить: прежний список остаётся под сообщением. -->
    <template v-if="members.length > 0">
      <v-row density="comfortable">
        <v-col cols="12" sm="8">
          <v-text-field
            v-model="query" :placeholder="$t(mobile ? 'users.searchPlaceholderShort' : 'users.searchPlaceholder')"
            :aria-label="$t('users.search')" :prepend-inner-icon="mdiMagnify" variant="outlined" density="comfortable" hide-details
          />
        </v-col>
        <v-col cols="12" sm="4">
          <v-select
            v-model="roleFilter" :items="roleOptions" :aria-label="$t('users.roleFilter')"
            variant="outlined" density="comfortable" hide-details
          />
        </v-col>
      </v-row>
      <p role="status" class="text-body-medium text-medium-emphasis my-3">{{ $t('users.count', filtered.length) }}</p>
      <v-empty-state
        v-if="filtered.length === 0" :icon="mdiMagnify" :title="$t('users.emptyTitle')" :text="$t('users.emptyText')"
      >
        <template #actions><v-btn color="primary" variant="tonal" @click="reset">{{ $t('users.reset') }}</v-btn></template>
      </v-empty-state>
      <UsersCards v-else-if="!lgAndUp" :members="filtered" :self-id="selfId" @edit="openForm" />
      <UsersTable v-else :members="filtered" :self-id="selfId" :roles="roles" @role="askRole" @edit="openForm" @block="askBlock" />
    </template>

    <UserFormDialog
      v-model="formOpen" :member="edited" :roles="roles" :busy="busy" :add="users.add" :update="users.update"
      @saved="saved" @block="askBlock"
    />
    <ConfirmDialog v-model="confirmOpen" v-bind="question" :busy="busy" @confirm="confirm" />
  </v-container>

  <v-footer v-if="mobile && members.length > 0" app border="t">
    <v-btn block color="primary" variant="flat" min-height="48" :prepend-icon="mdiPlus" @click="openForm(null)">{{ $t('users.addLong') }}</v-btn>
  </v-footer>
</template>
