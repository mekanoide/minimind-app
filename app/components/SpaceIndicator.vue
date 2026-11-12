<script lang="ts" setup>
import type { DropdownMenuItem } from '#ui/types'
import { useSpaceSharing } from '../composables/useSpaceSharing'

const contextsStore = useContextsStore()
const { t } = useI18n()
const toast = useToast()
const { openConfirmation } = useConfirmation()
const { isDesktop } = useDeviceType()

const {
  isLoading: shareLoading,
  error: shareError,
  members: shareMembers,
  requests: shareRequests,
  activeLink,
  pastLinks,
  isOwner,
  isOffline,
  open: openSharing,
  createLink,
  revokeLink,
  approve,
  reject,
  removeMember,
  updateAlias,
  rotateKey,
  leave,
  deleteSpace
} = useSpaceSharing()

const isSelectorOpen = ref(false)
const isEditOpen = ref(false)
const isDeleteOpen = ref(false)
const isShareOpen = ref(false)
const shareDangerOpen = ref(false)
const shareSpaceName = ref('')

const currentContext = computed(() => contextsStore.currentContext)
const kind = computed(() =>
  currentContext.value ? contextsStore.spaceKind(currentContext.value.id) : null
)
const isShared = computed(() =>
  currentContext.value ? contextsStore.isSpaceShared(currentContext.value.id) : false
)
const pendingRequests = computed(() =>
  currentContext.value
    ? contextsStore.pendingRequestsFor(currentContext.value.id)
    : 0
)
const shareRole = computed(() => (isOwner.value ? 'owner' : 'member'))

// A member cannot rename or recolour: the metadata is sealed on the server.
const canEdit = computed(() => kind.value === 'owner')
const canShare = computed(
  () => kind.value === 'owner' || kind.value === 'member'
)

// A member always leaves; an owner or a read-only copy needs another Space to
// land on, so the last one stays.
const deleteAllowed = computed(
  () => kind.value === 'member' || contextsStore.contexts.length > 1
)
const deleteLabel = computed(() => {
  if (kind.value === 'member') return t('sharing.members.leave')
  if (kind.value === 'read_only') return t('spaces.read_only.delete_local')
  return t('delete')
})

const menuItems = computed<DropdownMenuItem[]>(() => {
  const items: DropdownMenuItem[] = []

  if (canEdit.value) {
    items.push({
      label: t('edit'),
      icon: 'i-mingcute-pencil-line',
      onClick: () => {
        isEditOpen.value = true
      }
    })
  }

  if (canShare.value) {
    items.push({
      label: kind.value === 'member' ? t('sharing.tabs.members') : t('share'),
      icon: 'i-mingcute-group-3-line',
      onClick: () => {
        void openShare(false)
      }
    })
  }

  items.push({
    label: deleteLabel.value,
    icon: kind.value === 'member' ? 'i-mingcute-exit-line' : 'i-mingcute-delete-line',
    disabled: !deleteAllowed.value,
    onClick: () => {
      void handleDelete()
    }
  })

  return items
})

function handleSelect() {
  isSelectorOpen.value = false
}

/**
 * Sharing opens the dialog normally; deleting a shared Space opens it with the
 * danger section unfolded, since the server owns the deletion.
 */
async function openShare(danger = false) {
  const target = currentContext.value
  if (!target) return

  shareSpaceName.value = target.name
  shareDangerOpen.value = danger
  isShareOpen.value = true
  await openSharing(target)
}

function notifySharingError() {
  toast.add({
    title: t(`sharing.errors.${shareError.value ?? 'failed'}`),
    icon: 'i-mingcute-alert-line'
  })
}

/**
 * Leaving drops the membership on the server and freezes the local copy. If
 * the left Space was the current one, the user lands on the next Space.
 */
async function handleLeave() {
  const target = currentContext.value
  if (!target) return

  const confirmed = await openConfirmation({
    title: t('sharing.members.leave_confirm', { space: target.name }),
    description: t('sharing.members.leave_body'),
    confirmMessage: t('sharing.members.leave')
  })
  if (!confirmed) return

  // The membership id arrives with the sharing view, so leave needs a load.
  if (!isShareOpen.value) {
    await openSharing(target)
    if (shareError.value) {
      notifySharingError()
      return
    }
  }

  const left = await leave()
  if (!left) {
    notifySharingError()
    return
  }
  isShareOpen.value = false

  if (contextsStore.currentContext?.id === target.id) {
    const next = contextsStore.contexts.find(
      (context) => context.id !== target.id
    )
    if (next) await contextsStore.setCurrentContext(next)
  }
}

async function handleDeleteLocalCopy() {
  const target = currentContext.value
  if (!target) return

  const confirmed = await openConfirmation({
    title: t('spaces.read_only.delete_local'),
    description: t('spaces.read_only.delete_local_confirm'),
    confirmMessage: t('spaces.read_only.delete_local')
  })
  if (!confirmed) return
  await contextsStore.deleteLocalCopy(target.id)
}

async function handleDelete() {
  if (!deleteAllowed.value) return

  if (kind.value === 'member') {
    await handleLeave()
    return
  }
  if (kind.value === 'read_only') {
    await handleDeleteLocalCopy()
    return
  }
  if (isShared.value) {
    await openShare(true)
    return
  }
  isDeleteOpen.value = true
}

async function handleDeleteConfirmed() {
  const target = currentContext.value
  if (!target) return

  await contextsStore.removeContext(target.id)

  const toastInstance = toast.add({
    title: t('contexts.deleted'),
    icon: 'i-mingcute-delete-line',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await contextsStore.restoreContext(target.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

async function handleShareDeleteSpace() {
  await deleteSpace()
  isShareOpen.value = false
}
</script>

<template>
  <div class="flex min-w-0 items-center gap-1">
    <ResponsivePopover v-model="isSelectorOpen" class="min-w-0 flex-1">
      <UButton
        variant="ghost"
        color="neutral"
        size="lg"
        class="min-w-0 w-full flex justify-start gap-2"
        :aria-label="$t('contexts.selector_title')"
        :title="$t('contexts.selector_title')"
      >
        <UIcon
          name="i-mingcute-classify-line"
          size="24"
          class="text-primary shrink-0"
        />
        <span class="flex-1 text-left truncate">
          {{ currentContext?.name }}
        </span>
        <span
          v-if="pendingRequests > 0"
          class="rounded-full bg-primary text-inverted text-xs px-2 py-0.5 shrink-0"
          :aria-label="$t('spaces.pending_requests', { count: pendingRequests })"
        >
          {{ pendingRequests }}
        </span>
      </UButton>
      <template #content>
        <ContextSelector
          :class="isDesktop ? 'w-72' : 'w-full'"
          @select="handleSelect"
        />
      </template>
    </ResponsivePopover>

    <ResponsiveMenu v-if="currentContext" :items="menuItems" class="shrink-0">
      <UButton
        variant="ghost"
        color="neutral"
        size="lg"
        icon="i-mingcute-more-2-line"
        :aria-label="$t('spaces.more_actions')"
        :title="$t('spaces.more_actions')"
      />
    </ResponsiveMenu>

    <SpaceEditDialog
      v-if="currentContext"
      v-model="isEditOpen"
      :context="currentContext"
    />
    <SpaceDeleteDialog
      v-if="currentContext"
      v-model="isDeleteOpen"
      :space-name="currentContext.name"
      @confirm="handleDeleteConfirmed"
    />
    <ShareDialog
      v-if="currentContext"
      v-model="isShareOpen"
      :space-name="shareSpaceName"
      :role="shareRole"
      :members="shareMembers"
      :requests="shareRequests"
      :active-link="activeLink"
      :past-links="pastLinks"
      :is-offline="isOffline"
      :loading="shareLoading"
      :error="shareError"
      :danger-open="shareDangerOpen"
      @approve="approve"
      @reject="reject"
      @remove="removeMember"
      @update-alias="updateAlias"
      @create-link="createLink"
      @rotate-link="createLink"
      @revoke-link="revokeLink"
      @rotate-key="rotateKey"
      @delete-space="handleShareDeleteSpace"
      @leave="handleLeave"
    />
  </div>
</template>
