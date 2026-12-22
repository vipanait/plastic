import type { Member, Role, UpdateMember } from '@plastic/contracts'
import { computed, ref } from 'vue'
import { type Api, ApiError } from '../../shared/api-client.ts'
import { errorKey } from '../../shared/error-key.ts'

export type DisplayStatus = 'active' | 'invited' | 'blocked'
export type MemberChange = Omit<UpdateMember, 'version'>

export const displayStatus = (member: Member): DisplayStatus =>
  member.status === 'blocked' ? 'blocked' : member.has_signed_in ? 'active' : 'invited'

export function useUsers(api: Pick<Api, 'listMembers' | 'addMember' | 'updateMember'>) {
  const members = ref<Member[]>([])
  const query = ref('')
  const roleFilter = ref<Role | null>(null)
  const loading = ref(false)
  const busy = ref(false)
  /** Ключ текста, если список не загрузился. */
  const error = ref<string | null>(null)

  const filtered = computed(() => {
    const text = query.value.trim().toLowerCase()
    return members.value.filter(
      (member) =>
        (!roleFilter.value || member.role === roleFilter.value) &&
        (member.full_name.toLowerCase().includes(text) || member.email.toLowerCase().includes(text)),
    )
  })

  async function load(): Promise<void> {
    loading.value = true
    try {
      members.value = await api.listMembers()
      error.value = null
    } catch (cause) {
      error.value = errorKey(cause)
    } finally {
      loading.value = false
    }
  }

  const put = (saved: Member) => {
    members.value = [...members.value.filter((member) => member.id !== saved.id), saved].sort((a, b) =>
      a.full_name.localeCompare(b.full_name),
    )
  }

  /** false — другой запрос ещё идёт, этот не отправлен. */
  async function save(request: () => Promise<Member>): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    try {
      put(await request())
      return true
    } catch (cause) {
      // Список на экране устарел: перечитываем, чтобы повтор был по свежим данным.
      if (cause instanceof ApiError && (cause.code === 'VERSION_CONFLICT' || cause.code === 'MEMBER_NOT_FOUND')) await load()
      throw cause
    } finally {
      busy.value = false
    }
  }

  return {
    members,
    filtered,
    query,
    roleFilter,
    loading,
    busy,
    error,
    load,
    add: (body: Parameters<Api['addMember']>[0]) => save(() => api.addMember(body)),
    update: (member: Member, change: MemberChange) =>
      save(() => api.updateMember(member.id, { version: member.version, ...change })),
  }
}
