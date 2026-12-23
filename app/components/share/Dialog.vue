<script setup lang="ts">
import type { Space } from '../../../types/v6'
import { useSpaceSharing } from '../../composables/useSpaceSharing'

/**
 * Everything about sharing one Space. The caller only says which Space and
 * whether to open the danger section: members, requests, links and every
 * mutation come from `useSpaceSharing`, so no prop or event has to be wired.
 */
const props = defineProps<{
  space: Space
  /* Delete opens the dialog straight into the danger section. */
  dangerOpen?: boolean
}>()

const open = defineModel<boolean>()

const { t } = useI18n()

const {
  isLoading,
  error,
  members,
  requests,
  activeLinks,
  pastLinks,
  isOwner,
  isOffline,
  open: loadSharing,
  createLink,
  rotateLink,
  revokeLink,
  approve,
  reject,
  removeMember,
  rotateKey,
  updateAlias,
  leaveSpace,
  deleteSpace,
  notifyError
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
const hasMembers = computed(() => members.value.length > 1)
const hasRequests = computed(() => requests.value.length > 0)
const onlyYou = computed(() => members.value.length <= 1 && requests.value.length === 0)
const isLeaveConfirmOpen = ref(false)

async function handleLeave(): Promise<void> {
  isLeaveConfirmOpen.value = true
}

async function confirmLeave(): Promise<void> {
  isLeaveConfirmOpen.value = false
  if (await leaveSpace(props.space, { confirm: false })) open.value = false
}

async function handleDeleteSpace(): Promise<void> {
  await deleteSpace()
  if (error.value) {
    notifyError()
    return
  }
  open.value = false
}
</script>

<template>
  <UiDialog v-model="open" :title="t('sharing.title', { space: spaceName })">
    <div v-if="isLoading" class="flex items-center justify-center gap-3 py-10 text-muted">
      <UIcon name="i-iconoven-spinner" class="animate-spin text-2xl" />
      <span>{{ t('sharing.loading') }}</span>
    </div>
    <p v-else-if="error" class="text-sm text-error">
      {{ t(`sharing.errors.${error}`) }}
    </p>
    <section v-else class="space-y-6 max-h-[75dvh] overflow-y-auto pr-1">
      <ShareLinkCard
        v-if="isOwner"
        :active-links="activeLinks"
        :past-links="pastLinks"
        :is-offline="isOffline"
        @create="createLink"
        @rotate="rotateLink"
        @revoke="revokeLink"
      />

      <p v-if="isOwner && onlyYou" class="text-sm text-muted">
        {{ t('sharing.members.only_you') }}
      </p>

      <section v-if="!isOwner || hasMembers" class="space-y-3">
        <h3 class="text-base font-bold">{{ t('sharing.tabs.members') }}</h3>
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

      <ShareDangerSection
        v-if="isOwner && (!onlyYou || dangerOpen)"
        :is-offline="isOffline"
        :space-name="spaceName"
        :member-count="members.length"
        :open="dangerOpen"
        @rotate-key="rotateKey"
        @delete-space="handleDeleteSpace"
      />
    </section>
  </UiDialog>
</template>
