<script setup lang="ts">
import { useContextsStore } from '../stores/contexts'
import { useSharingPreview } from '../composables/useSharingPreview'
import type { Context } from '../../types/content'
import { VueDraggable } from 'vue-draggable-plus'
import { MAX_CONTEXTS } from '../constants/contexts'

const contextsStore = useContextsStore()
const toast = useToast()

const { t } = useI18n()

const {
  spaceName: shareSpaceName,
  members: shareMembers,
  pendingRequests,
  approvedRequests,
  activeLink,
  pastLinks,
  setMode: setSharingMode,
  approveRequest,
  rejectRequest,
  removeMember,
  updateAlias,
  createLink,
  revokeLink,
  rotateLink,
  rotateKey,
  deleteSpace
} = useSharingPreview()

const isShareOpen = ref(false)
const shareRequests = computed(() => [
  ...pendingRequests.value,
  ...approvedRequests.value
])

const isOpen = computed({
  get: () => contextsStore.isShowingContexts,
  set: (value) => {
    contextsStore.isShowingContexts = value
  }
})

const canAddNewContext = computed(() => {
  return contextsStore.contexts.length < MAX_CONTEXTS
})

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

/**
 * The v5 Context is not a v6 Space yet. Until the foundation lands, the
 * dialog opens in the empty mock state so the entry point and layout can be
 * reviewed without touching the real context.
 */
function openShare(context: Context) {
  shareSpaceName.value = context.name
  setSharingMode('empty')
  isShareOpen.value = true
}

function handleShareApprove(requestId: string) {
  approveRequest(requestId)
  toast.add({ title: t('sharing.requests.approve'), icon: 'i-mingcute-check-line' })
}

function handleShareReject(requestId: string) {
  rejectRequest(requestId)
  toast.add({ title: t('sharing.requests.reject'), icon: 'i-mingcute-close-line' })
}

function handleShareRemove(membershipId: string) {
  removeMember(membershipId)
  toast.add({ title: t('sharing.members.remove'), icon: 'i-mingcute-delete-line' })
}

function handleShareUpdateAlias(membershipId: string, alias: string) {
  updateAlias(membershipId, alias)
}

function handleShareCreateLink() {
  createLink()
  toast.add({ title: t('sharing.links.create'), icon: 'i-mingcute-link-line' })
}

function handleShareRotateLink() {
  rotateLink()
  toast.add({ title: t('sharing.links.rotate'), icon: 'i-mingcute-refresh-4-line' })
}

function handleShareRevokeLink() {
  revokeLink()
  toast.add({ title: t('sharing.links.revoke'), icon: 'i-mingcute-close-line' })
}

function handleShareRotateKey() {
  rotateKey()
  toast.add({ title: t('sharing.danger.rotate_key'), icon: 'i-mingcute-lock-line' })
}

function handleShareDeleteSpace() {
  deleteSpace()
  isShareOpen.value = false
  toast.add({ title: t('sharing.danger.delete_space'), icon: 'i-mingcute-delete-line' })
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
      <footer class="flex justify-center">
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
      </footer>
    </section>
  </ResponsiveDialog>

  <ShareDialog
    v-model="isShareOpen"
    :space-name="shareSpaceName"
    role="owner"
    :members="shareMembers"
    :requests="shareRequests"
    :active-link="activeLink"
    :past-links="pastLinks"
    :is-offline="false"
    @approve="handleShareApprove"
    @reject="handleShareReject"
    @remove="handleShareRemove"
    @update-alias="handleShareUpdateAlias"
    @create-link="handleShareCreateLink"
    @rotate-link="handleShareRotateLink"
    @revoke-link="handleShareRevokeLink"
    @rotate-key="handleShareRotateKey"
    @delete-space="handleShareDeleteSpace"
  />
</template>
