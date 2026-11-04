<script setup lang="ts">
import type { SharingMemberView } from '../../types/sharing'

const props = defineProps<{
  member: SharingMemberView
  canRemove: boolean
  canLeave: boolean
  canEditAlias: boolean
  showFingerprint: boolean
  offline: boolean
}>()

const emit = defineEmits<{
  (event: 'remove', membershipId: string): void
  (event: 'leave', membershipId: string): void
  (event: 'update-alias', membershipId: string, alias: string): void
}>()

const { t } = useI18n()
const toast = useToast()

const isEditingAlias = ref(false)
const aliasDraft = ref(props.member.alias)
const isFingerprintVisible = ref(false)

const displayAlias = computed(() =>
  props.member.isYou
    ? t('sharing.members.you', { alias: props.member.alias })
    : props.member.alias
)
const roleLabel = computed(() =>
  props.member.role === 'owner'
    ? t('spaces.badge.owner')
    : t('spaces.badge.member')
)
const joinedLabel = computed(() =>
  t('sharing.members.joined', {
    date: new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium'
    }).format(new Date(props.member.joinedAt))
  })
)
const disabledReason = computed(() =>
  props.offline ? t('sharing.requires_connection') : undefined
)

function startEditingAlias() {
  aliasDraft.value = props.member.alias
  isEditingAlias.value = true
}

function saveAlias() {
  const alias = aliasDraft.value.trim()
  if (!alias) return
  emit('update-alias', props.member.membershipId, alias)
  isEditingAlias.value = false
}

async function copyFingerprint() {
  try {
    await navigator.clipboard.writeText(props.member.fingerprint)
    toast.add({ title: t('sharing.copied'), icon: 'i-mingcute-check-line' })
  } catch {
    toast.add({ title: t('sharing.error'), icon: 'i-mingcute-alert-line' })
  }
}
</script>

<template>
  <li class="flex flex-col gap-3 p-4 rounded-3xl bg-elevated/60">
    <div class="flex flex-wrap items-center gap-2">
      <UIcon
        name="i-mingcute-user-3-line"
        class="text-primary shrink-0"
        aria-hidden="true"
      />
      <div class="flex-1 min-w-0">
        <p class="text-base font-bold truncate">{{ displayAlias }}</p>
        <p class="text-sm text-muted">{{ joinedLabel }}</p>
      </div>
      <UBadge
        :color="member.role === 'owner' ? 'primary' : 'neutral'"
        variant="subtle"
      >
        {{ roleLabel }}
      </UBadge>
      <UButton
        v-if="canEditAlias"
        variant="ghost"
        color="neutral"
        size="lg"
        icon="i-mingcute-pencil-line"
        :aria-label="$t('sharing.members.edit_alias')"
        :title="disabledReason"
        :disabled="offline"
        @click="startEditingAlias"
      />
      <UButton
        v-if="canRemove"
        variant="ghost"
        color="error"
        size="lg"
        icon="i-mingcute-delete-line"
        :label="$t('sharing.members.remove')"
        :title="disabledReason"
        :disabled="offline"
        @click="emit('remove', member.membershipId)"
      />
      <UButton
        v-else-if="canLeave"
        variant="ghost"
        color="error"
        size="lg"
        icon="i-mingcute-exit-line"
        :label="$t('sharing.members.leave')"
        :title="disabledReason"
        :disabled="offline"
        @click="emit('leave', member.membershipId)"
      />
    </div>

    <form
      v-if="isEditingAlias"
      class="flex flex-wrap items-center gap-2"
      @submit.prevent="saveAlias"
    >
      <UInput
        v-model="aliasDraft"
        size="lg"
        class="flex-1 min-w-40"
        :maxlength="64"
        :aria-label="$t('sharing.members.edit_alias')"
        :disabled="offline"
      />
      <UButton
        type="submit"
        size="lg"
        icon="i-mingcute-check-line"
        :aria-label="$t('sharing.members.save_alias')"
        :disabled="offline"
      />
      <UButton
        type="button"
        variant="ghost"
        color="neutral"
        size="lg"
        icon="i-mingcute-close-line"
        :aria-label="$t('sharing.members.cancel_alias')"
        @click="isEditingAlias = false"
      />
    </form>

    <div v-if="showFingerprint" class="flex flex-wrap items-center gap-2">
      <UButton
        v-if="!isFingerprintVisible"
        variant="link"
        color="primary"
        size="lg"
        :label="$t('sharing.members.fingerprint')"
        :disabled="offline"
        @click="isFingerprintVisible = true"
      />
      <template v-else>
        <code class="text-sm text-muted break-all">{{
          member.fingerprint
        }}</code>
        <UButton
          variant="ghost"
          color="neutral"
          size="lg"
          icon="i-mingcute-copy-2-line"
          :aria-label="$t('sharing.members.fingerprint')"
          @click="copyFingerprint"
        />
      </template>
    </div>
  </li>
</template>
