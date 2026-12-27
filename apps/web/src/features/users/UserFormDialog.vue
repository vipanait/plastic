<script setup lang="ts">
import type { AddMember, Member, Role } from '@plastic/contracts'
import { AccessError, Email, parseName } from '@plastic/domain'
import { reactive, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'
import { ApiError } from '../../shared/api-client.ts'
import { errorKey } from '../../shared/error-key.ts'
import StatusChip from './StatusChip.vue'
import type { MemberChange } from './use-users.ts'

const props = defineProps<{
  /** null — добавляем нового. */
  member: Member | null
  roles: { value: Role; title: string }[]
  busy: boolean
  add: (body: AddMember) => Promise<boolean>
  update: (member: Member, change: MemberChange) => Promise<boolean>
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [toast: string]; block: [member: Member] }>()

const { mobile, lgAndUp } = useDisplay()
const form = reactive({ full_name: '', email: '', role: 'worker' as Role })
const errors = reactive<{ full_name: string | null; email: string | null }>({ full_name: null, email: null })
const failure = ref<string | null>(null)

function fill() {
  Object.assign(form, { full_name: props.member?.full_name ?? '', email: props.member?.email ?? '', role: props.member?.role ?? 'worker' })
  Object.assign(errors, { full_name: null, email: null })
}
watch(open, (now) => {
  if (!now) return
  failure.value = null
  fill()
}, { immediate: true })
// Запись изменил кто-то другой: показываем новые данные, иначе сохранение затёрло бы их.
watch(() => props.member?.version, fill)

/** Правила те же, что в API: они лежат в домене. */
function checked<T>(field: 'full_name' | 'email', parse: () => T): T | null {
  try {
    errors[field] = null
    return parse()
  } catch (error) {
    if (!(error instanceof AccessError)) throw error
    errors[field] = `error.${error.code}`
    return null
  }
}

async function submit() {
  failure.value = null
  const full_name = checked('full_name', () => parseName(form.full_name))
  const { member } = props
  const email = member ? member.email : checked('email', () => Email.parse(form.email).value)
  if (full_name === null || email === null) return

  try {
    if (!member) {
      if (await props.add({ email, full_name, role: form.role })) emit('saved', 'toast.added')
      return
    }
    const change: MemberChange = {
      ...(full_name === member.full_name ? {} : { full_name }),
      ...(form.role === member.role ? {} : { role: form.role }),
    }
    if (Object.keys(change).length === 0) open.value = false
    else if (await props.update(member, change)) emit('saved', 'toast.saved')
  } catch (error) {
    const field = error instanceof ApiError ? error.fields.find((name) => name === 'email' || name === 'full_name') : undefined
    if (field === 'email' || field === 'full_name') errors[field] = errorKey(error)
    else failure.value = errorKey(error)
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="480" :fullscreen="mobile" :persistent="busy" scrollable>
    <v-card :title="$t(member ? 'userForm.editTitle' : 'userForm.addTitle')" :subtitle="member?.email">
      <template v-if="member" #append><StatusChip :member="member" /></template>
      <v-card-text class="pt-3">
        <v-form id="user-form" class="d-flex flex-column ga-2" @submit.prevent="submit">
          <v-alert v-if="failure" type="error" variant="tonal">{{ $t(failure) }}</v-alert>
          <v-text-field
            v-model="form.full_name" :label="$t('field.name')" variant="outlined" autocomplete="off" maxlength="200"
            :error-messages="errors.full_name ? [$t(errors.full_name)] : []" @update:model-value="errors.full_name = null"
          />
          <v-text-field
            v-if="!member" v-model="form.email" :label="$t('field.googleEmail')" variant="outlined" inputmode="email"
            autocomplete="off" autocapitalize="none"
            :error-messages="errors.email ? [$t(errors.email)] : []" @update:model-value="errors.email = null"
          />
          <v-radio-group v-model="form.role" :label="$t('field.role')" color="primary" hide-details>
            <v-radio v-for="role in roles" :key="role.value" :value="role.value">
              <template #label>
                <div class="py-2">
                  <div>{{ role.title }}</div>
                  <div class="text-body-small">{{ $t(`roleHint.${role.value}`) }}</div>
                </div>
              </template>
            </v-radio>
          </v-radio-group>
          <v-alert variant="tonal" density="compact" :text="$t(member ? 'userForm.emailLocked' : 'userForm.noInvite')" />
          <!-- В таблице для этого своя кнопка. Блокировка не относится к полям формы: сохраняется сразу после своего вопроса. -->
          <template v-if="member && !lgAndUp">
            <v-divider class="my-4" />
            <v-btn
              block variant="outlined" min-height="48" :color="member.status === 'blocked' ? 'primary' : 'error'" :disabled="busy" @click="emit('block', member)"
            >{{ $t(member.status === 'blocked' ? 'users.unblock' : 'users.block') }}</v-btn>
          </template>
        </v-form>
      </v-card-text>
      <template #actions>
        <v-spacer />
        <v-btn :disabled="busy" @click="open = false">{{ $t('common.cancel') }}</v-btn>
        <v-btn type="submit" form="user-form" color="primary" variant="flat" :loading="busy">
          {{ $t(member ? 'common.save' : 'users.add') }}
        </v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
