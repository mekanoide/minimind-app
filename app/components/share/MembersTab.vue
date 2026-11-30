<script setup lang="ts">
import type { SharingMemberView } from '../../../types/sharing'

defineProps<{
  members: SharingMemberView[]
  isOwner: boolean
  offline: boolean
}>()

const emit = defineEmits<{
  (event: 'remove', membershipId: string): void
  (event: 'leave', membershipId: string): void
  (event: 'update-alias', membershipId: string, alias: string): void
}>()

const { t } = useI18n()
</script>

<template>
  <section class="space-y-3">
    <p v-if="members.length <= 1" class="text-sm text-muted">
      {{ t('sharing.members.only_you') }}
    </p>
    <ul class="space-y-2" :aria-label="t('sharing.tabs.members')">
      <ShareMemberRow
        v-for="member in members"
        :key="member.membershipId"
        :member="member"
        :can-remove="isOwner && !member.isYou && member.role !== 'owner'"
        :can-leave="!isOwner && member.isYou"
        :can-edit-alias="member.isYou"
        :show-fingerprint="isOwner"
        :offline="offline"
        @remove="emit('remove', $event)"
        @leave="emit('leave', $event)"
        @update-alias="(membershipId, alias) => emit('update-alias', membershipId, alias)"
      />
    </ul>
  </section>
</template>
