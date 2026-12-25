<script setup lang="ts">
import type { SharingMemberView } from '../../../types/sharing'
import { MAX_SPACE_ALIAS_LENGTH } from '../../constants/spaces'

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
  const alias = value.trim().slice(0, MAX_SPACE_ALIAS_LENGTH)
  if (!alias || alias === props.member.alias) return
  emit('update-alias', props.member.membershipId, alias)
}
</script>

<template>
  <li class="border-t border-default py-2 first:border-none">
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex-1 min-w-0">
        <div class="flex min-w-0 items-center justify-start gap-1">
          <UiEditableText
            v-if="canEdit"
            class="min-w-0 w-fit"
            :model-value="member.alias"
            :placeholder="$t('join.alias')"
            :edit-label="$t('sharing.members.edit_alias')"
            :maxlength="MAX_SPACE_ALIAS_LENGTH"
            @update:model-value="saveAlias"
          />
          <p v-else class="min-w-0 truncate">{{ member.alias }}</p>
          <span v-if="member.isYou" class="shrink-0 text-muted">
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
        :aria-label="$t('sharing.members.remove_named', { alias: member.alias })"
        :title="disabledReason ?? $t('sharing.members.remove_named', { alias: member.alias })"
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
