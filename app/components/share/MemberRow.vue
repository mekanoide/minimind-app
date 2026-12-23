<script setup lang="ts">
import type { SharingMemberView } from '../../../types/sharing'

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

const roleLabel = computed(() =>
  props.member.role === 'owner' ? t('spaces.badge.owner') : t('spaces.badge.member')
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
const canEdit = computed(() => props.canEditAlias && !props.offline)

function saveAlias(value: string) {
  const alias = value.trim()
  if (!alias || alias === props.member.alias) return
  emit('update-alias', props.member.membershipId, alias)
}
</script>

<template>
  <li class="flex flex-col gap-3 p-4 rounded-xl">
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex-1 min-w-0">
        <div class="flex min-w-0 items-center gap-1 text-base font-bold">
          <UiEditableText
            v-if="canEdit"
            class="min-w-0 flex-1"
            :model-value="member.alias"
            :placeholder="$t('join.alias')"
            :maxlength="64"
            @update:model-value="saveAlias"
          />
          <p v-else class="min-w-0 flex-1 truncate">{{ member.alias }}</p>
          <span v-if="member.isYou" class="shrink-0 text-sm font-normal text-muted">
            ({{ t('sharing.members.you') }})
          </span>
        </div>
        <p class="text-sm text-muted">{{ joinedLabel }}</p>
      </div>
      <UBadge :color="member.role === 'owner' ? 'primary' : 'neutral'" variant="subtle">
        {{ roleLabel }}
      </UBadge>
      <UButton
        v-if="canRemove"
        variant="ghost"
        color="error"
        size="lg"
        icon="i-iconoven-trash"
        :aria-label="$t('sharing.members.remove')"
        :title="disabledReason"
        :disabled="offline"
        @click="emit('remove', member.membershipId)"
      />
      <UButton
        v-else-if="canLeave"
        variant="ghost"
        color="error"
        size="lg"
        icon="i-iconoven-log-out"
        :label="$t('sharing.members.leave')"
        :title="disabledReason"
        :disabled="offline"
        @click="emit('leave', member.membershipId)"
      />
    </div>
  </li>
</template>
