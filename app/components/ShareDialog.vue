<script setup lang="ts">
import type { Context } from '../../types/content'
import { useSpaceSharing } from '../composables/useSpaceSharing'

/**
 * Everything about sharing one Space. The caller only says which Space and
 * whether to open the danger section: members, requests, links and every
 * mutation come from `useSpaceSharing`, so no prop or event has to be wired.
 */
const props = defineProps<{
  space: Context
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
  activeLink,
  pastLinks,
  isOwner,
  isOffline,
  open: loadSharing,
  createLink,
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
const pending = computed(() =>
  requests.value.filter((request) => request.status === 'pending')
)
const approved = computed(() =>
  requests.value.filter((request) => request.status === 'approved')
)
const hasMembers = computed(() => members.value.length > 1)
const hasRequests = computed(() => requests.value.length > 0)
const onlyYou = computed(
  () => members.value.length <= 1 && requests.value.length === 0
)
const isDeleteOpen = ref(false)

async function handleLeave(): Promise<void> {
  if (await leaveSpace(props.space)) open.value = false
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
  <ResponsiveDialog
    v-model="open"
    :title="t('sharing.title', { space: spaceName })"
  >
    <div
      v-if="isLoading"
      class="flex items-center justify-center gap-3 py-10 text-muted"
    >
      <UIcon name="i-mingcute-loading-line" class="animate-spin text-2xl" />
      <span>{{ t('sharing.loading') }}</span>
    </div>
    <p v-else-if="error" class="text-sm text-error">
      {{ t(`sharing.errors.${error}`) }}
    </p>
    <section v-else class="space-y-6 max-h-[75dvh] overflow-y-auto pr-1">
      <ShareLinkCard
        v-if="isOwner"
        :active-link="activeLink"
        :past-links="pastLinks"
        :is-offline="isOffline"
        @create="createLink"
        @rotate="createLink"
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
        :open="dangerOpen"
        @rotate-key="rotateKey"
        @delete-space="isDeleteOpen = true"
      />
    </section>

    <footer class="flex justify-end pt-4">
      <UButton
        variant="outline"
        color="neutral"
        size="xl"
        icon="i-mingcute-close-line"
        :label="t('close')"
        @click="open = false"
      />
    </footer>

    <ShareDeleteSpaceDialog
      v-model="isDeleteOpen"
      :space-name="spaceName"
      :member-count="members.length"
      :offline="isOffline"
      @confirm="handleDeleteSpace"
    />
  </ResponsiveDialog>
</template>
