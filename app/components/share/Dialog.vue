<script setup lang="ts">
import type { Space } from '../../../types/v6'
import { useSpaceSharing } from '../../composables/useSpaceSharing'

/**
 * Everything about sharing one Space. The caller only says which Space to
 * share: links, members and mutations come from `useSpaceSharing`, so no prop
 * or event has to be wired.
 */
const props = defineProps<{
  space: Space
}>()

const open = defineModel<boolean>()

const { t } = useI18n()

const {
  isLoading,
  error,
  members,
  requests,
  activeLinks,
  isOwner,
  isOffline,
  requiresSubscription,
  open: loadSharing,
  createLink,
  revokeLink,
  approve,
  reject,
  removeMember,
  updateAlias,
  leaveSpace
} = useSpaceSharing()

// The dialog loads its own data: opening it is the only signal a caller gives.
watch(
  [open, () => props.space.id],
  ([isOpen]) => {
    if (isOpen) void loadSharing(props.space)
  },
  { immediate: true }
)

const spaceName = computed(() => props.space.name)
const pending = computed(() => requests.value.filter((request) => request.status === 'pending'))
const approved = computed(() => requests.value.filter((request) => request.status === 'approved'))
const hasRequests = computed(() => requests.value.length > 0)
const isLeaveConfirmOpen = ref(false)

function handleLeave(): void {
  isLeaveConfirmOpen.value = true
}

function goToUpgrade(): void {
  open.value = false
}

async function confirmLeave(): Promise<void> {
  isLeaveConfirmOpen.value = false
  if (await leaveSpace(props.space, { confirm: false })) open.value = false
}
</script>

<template>
  <UiDialog v-model="open" :title="t('sharing.title', { space: spaceName })">
    <div
      v-if="isLoading"
      class="flex items-center justify-center gap-3 py-10 text-muted"
      role="status"
      aria-live="polite"
    >
      <UIcon name="i-iconoven-spinner" class="animate-spin text-2xl" aria-hidden="true" />
      <span>{{ t('sharing.loading') }}</span>
    </div>
    <section v-else-if="requiresSubscription" class="space-y-4">
      <h3 class="text-base font-bold">{{ t('sharing.upgrade.title') }}</h3>
      <p class="text-toned">{{ t('sharing.upgrade.description') }}</p>
      <p class="font-bold">
        {{ t('billing.price') }}
        <span class="font-normal text-muted">{{ t('billing.price_note') }}</span>
      </p>
      <UButton
        block
        size="xl"
        color="primary"
        :label="t('billing.upgrade')"
        to="/settings#minimind-sync"
        @click="goToUpgrade"
      />
    </section>
    <p v-else-if="error" class="text-sm text-error">
      {{ t(`sharing.errors.${error}`) }}
    </p>
    <section v-else class="space-y-6 max-h-[75dvh] overflow-y-auto pr-1">
      <ShareLinkCard
        v-if="isOwner"
        :active-links="activeLinks"
        :is-offline="isOffline"
        @create="createLink"
        @revoke="revokeLink"
      />

      <section>
        <h3 class="text-base font-bold mb-2">{{ t('sharing.tabs.members') }}</h3>
        <ShareMembersTab
          :members="members"
          :is-owner="isOwner"
          :offline="isOffline"
          @remove="removeMember"
          @leave="handleLeave"
          @update-alias="updateAlias"
        />
        <div
          v-if="isLeaveConfirmOpen"
          class="space-y-3 p-4 rounded-xl bg-elevated/80"
          role="group"
          :aria-label="t('sharing.members.leave')"
        >
          <p class="text-base font-bold">
            {{ t('sharing.members.leave_confirm', { space: spaceName }) }}
          </p>
          <p class="text-sm text-muted">{{ t('sharing.members.leave_body') }}</p>
          <div class="flex flex-wrap gap-2">
            <UButton
              size="lg"
              variant="outline"
              color="neutral"
              icon="i-iconoven-close"
              :label="t('cancel')"
              @click="isLeaveConfirmOpen = false"
            />
            <UButton
              size="lg"
              color="error"
              icon="i-iconoven-log-out"
              :label="t('sharing.members.leave')"
              :disabled="isOffline"
              @click="confirmLeave"
            />
          </div>
        </div>
      </section>

      <section v-if="isOwner && hasRequests" class="space-y-3">
        <h3 class="text-base font-bold">{{ t('sharing.tabs.requests') }}</h3>
        <ShareRequestsTab
          :pending="pending"
          :approved="approved"
          :offline="isOffline"
          @approve="approve"
          @reject="reject"
        />
      </section>
    </section>
  </UiDialog>
</template>
