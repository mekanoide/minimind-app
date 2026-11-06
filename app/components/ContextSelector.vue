<script setup lang="ts">
import { useContextsStore } from '../stores/contexts'
import { useSpaceSharing } from '../composables/useSpaceSharing'
import type { Context } from '../../types/content'
import { VueDraggable } from 'vue-draggable-plus'
import { MAX_CONTEXTS } from '../constants/contexts'
import { hasJoinIntent } from '../constants/join'

const contextsStore = useContextsStore()
const { openConfirmation } = useConfirmation()

const { t } = useI18n()

const shareSpaceName = ref('')
const shareTarget = ref<Context | null>(null)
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

const shareRole = computed(() => (isOwner.value ? 'owner' : 'member'))

const isShareOpen = ref(false)

const isOpen = computed({
  get: () => contextsStore.isShowingContexts,
  set: (value) => {
    contextsStore.isShowingContexts = value
  }
})

const canAddNewContext = computed(() => {
  return contextsStore.contexts.length < MAX_CONTEXTS
})

// The invitee's unfinished join lives in sessionStorage; the selector only
// points back at /join, which owns the flow and the Space name.
const hasPendingInvitation = ref(false)

watch(
  isOpen,
  (open) => {
    if (open) hasPendingInvitation.value = hasJoinIntent()
  },
  { immediate: true }
)

async function openPendingInvitation() {
  isOpen.value = false
  await navigateTo('/join')
}

const contexts = computed({
  get: () =>
    [...contextsStore.contexts].toSorted(
      (a, b) => (a.position ?? 0) - (b.position ?? 0)
    ),
  set: (value) => contextsStore.updateContextOrder(value as Context[])
})

function handleAddNewContext() {
  if (!canAddNewContext.value) return
  contextsStore.addNewContext(t('contexts.new_context'))
}

async function openShare(context: Context) {
  shareSpaceName.value = context.name
  shareTarget.value = context
  isShareOpen.value = true
  await openSharing(context)
}

/**
 * Leaving drops the membership on the server and freezes the local copy. If
 * the left Space was the current one, the user lands on the next Space.
 */
async function handleLeave() {
  const target = shareTarget.value
  if (!target) return

  const confirmed = await openConfirmation({
    title: t('sharing.members.leave_confirm', { space: target.name }),
    description: t('sharing.members.leave_body'),
    confirmMessage: t('sharing.members.leave')
  })
  if (!confirmed) return

  const left = await leave()
  if (!left) return
  isShareOpen.value = false

  if (contextsStore.currentContext?.id === target.id) {
    const next = contextsStore.contexts.find((context) => context.id !== target.id)
    if (next) await contextsStore.setCurrentContext(next)
  }
}

async function handleShareDeleteSpace() {
  await deleteSpace()
  isShareOpen.value = false
}
</script>

<template>
  <ResponsiveDialog v-model="isOpen">
    <section class="space-y-4">
      <header class="flex gap-2 justify-between items-center">
        <h3 class="font-bold flex-1">{{ $t('contexts.selector_title') }}</h3>
      </header>
      <VueDraggable
        v-model="contexts"
        :animation="200"
        :delay="200"
        ghost-class="ghost"
        chosen-class="chosen"
        class="space-y-2"
      >
        <ContextItem
          v-for="context in contexts"
          :key="context.id"
          :context="context"
          @select="isOpen = false"
          @share="openShare(context)"
        />
      </VueDraggable>
      <footer class="flex flex-col items-center gap-2">
        <UButton
          color="neutral"
          size="lg"
          class="self-center rounded-3xl"
          variant="outline"
          :disabled="!canAddNewContext"
          :label="$t('contexts.new_context')"
          icon="i-mingcute-add-line"
          @click="handleAddNewContext"
        />
        <UButton
          v-if="hasPendingInvitation"
          color="primary"
          size="lg"
          class="self-center rounded-3xl"
          variant="ghost"
          :label="$t('spaces.pending_invitations')"
          icon="i-mingcute-mail-line"
          @click="openPendingInvitation"
        />
      </footer>
    </section>
  </ResponsiveDialog>

  <ShareDialog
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
</template>
