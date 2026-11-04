<script setup lang="ts">
import type { SharingPreviewMode } from '../composables/useSharingPreview'

definePageMeta({
  layout: 'headerless'
})

if (!import.meta.dev) {
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
}

const { t } = useI18n()
const toast = useToast()

const {
  mode,
  spaceName,
  members,
  pendingRequests,
  approvedRequests,
  activeLink,
  pastLinks,
  keyEpoch,
  deleted,
  isOwner,
  isOffline,
  isReadOnly,
  setMode,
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

const isOpen = ref(true)
const dialogRequests = computed(() => [
  ...pendingRequests.value,
  ...approvedRequests.value
])

const modes: Array<{ value: SharingPreviewMode; label: string }> = [
  { value: 'owner', label: 'Owner' },
  { value: 'member', label: 'Member' },
  { value: 'read_only', label: 'Read-only' },
  { value: 'offline', label: 'Offline' },
  { value: 'empty', label: 'Empty' }
]

function selectMode(value: SharingPreviewMode) {
  setMode(value)
  isOpen.value = value !== 'read_only'
}

function handleApprove(requestId: string) {
  approveRequest(requestId)
  toast.add({ title: t('sharing.requests.approve'), icon: 'i-mingcute-check-line' })
}

function handleReject(requestId: string) {
  rejectRequest(requestId)
  toast.add({ title: t('sharing.requests.reject'), icon: 'i-mingcute-close-line' })
}

function handleRemove(membershipId: string) {
  removeMember(membershipId)
  toast.add({ title: t('sharing.members.remove'), icon: 'i-mingcute-delete-line' })
}

function handleLeave() {
  setMode('read_only')
  isOpen.value = false
  toast.add({ title: t('sharing.members.leave'), icon: 'i-mingcute-exit-line' })
}

function handleUpdateAlias(membershipId: string, alias: string) {
  updateAlias(membershipId, alias)
}

function handleCreateLink() {
  createLink()
  toast.add({ title: t('sharing.links.create'), icon: 'i-mingcute-link-line' })
}

function handleRotateLink() {
  rotateLink()
  toast.add({ title: t('sharing.links.rotate'), icon: 'i-mingcute-refresh-4-line' })
}

function handleRevokeLink() {
  revokeLink()
  toast.add({ title: t('sharing.links.revoke'), icon: 'i-mingcute-close-line' })
}

function handleRotateKey() {
  rotateKey()
  toast.add({ title: t('sharing.danger.rotate_key'), icon: 'i-mingcute-lock-line' })
}

function handleDeleteSpace() {
  deleteSpace()
  isOpen.value = false
  toast.add({ title: t('sharing.danger.delete_space'), icon: 'i-mingcute-delete-line' })
}

function handleDeleteLocal() {
  toast.add({ title: t('spaces.read_only.delete_local'), icon: 'i-mingcute-delete-line' })
}

function handleConvert() {
  toast.add({ title: t('spaces.read_only.convert'), icon: 'i-mingcute-folder-line' })
}
</script>

<template>
  <main class="px-4 py-8 w-full max-w-3xl mx-auto space-y-6">
    <header class="space-y-2">
      <h1 class="text-xl font-bold">Sharing UI preview</h1>
      <p class="text-sm text-muted">
        Dev-only mock of the ShareDialog and the read-only Space state. The real
        dialog uses <code>app/services/sharing.ts</code> and the v6 Spaces.
      </p>
    </header>

    <section class="flex flex-wrap gap-2" aria-label="Preview scenario">
      <UButton
        v-for="item in modes"
        :key="item.value"
        size="lg"
        :variant="mode === item.value ? 'solid' : 'outline'"
        :color="mode === item.value ? 'primary' : 'neutral'"
        :label="item.label"
        @click="selectMode(item.value)"
      />
    </section>

    <p class="text-xs text-muted">Space key epoch: {{ keyEpoch }}</p>

    <p v-if="deleted" class="text-sm text-error">
      The Space is deleted (mock).
    </p>

    <section
      v-if="isReadOnly"
      class="space-y-3 p-4 rounded-3xl bg-elevated/60"
      role="status"
    >
      <p class="font-bold text-error">{{ t('spaces.read_only.banner') }}</p>
      <div class="flex flex-wrap gap-2">
        <UButton
          variant="outline"
          color="neutral"
          size="lg"
          icon="i-mingcute-delete-line"
          :label="t('spaces.read_only.delete_local')"
          @click="handleDeleteLocal"
        />
        <UButton
          variant="outline"
          color="neutral"
          size="lg"
          icon="i-mingcute-folder-line"
          :label="t('spaces.read_only.convert')"
          @click="handleConvert"
        />
      </div>
    </section>

    <UButton
      v-else-if="!isOpen"
      size="lg"
      icon="i-mingcute-share-2-line"
      :label="t('sharing.title', { space: spaceName })"
      @click="isOpen = true"
    />

    <ShareDialog
      v-model="isOpen"
      :space-name="spaceName"
      :role="isOwner ? 'owner' : 'member'"
      :members="members"
      :requests="dialogRequests"
      :active-link="activeLink"
      :past-links="pastLinks"
      :is-offline="isOffline"
      @approve="handleApprove"
      @reject="handleReject"
      @remove="handleRemove"
      @leave="handleLeave"
      @update-alias="handleUpdateAlias"
      @create-link="handleCreateLink"
      @rotate-link="handleRotateLink"
      @revoke-link="handleRevokeLink"
      @rotate-key="handleRotateKey"
      @delete-space="handleDeleteSpace"
    />
  </main>
</template>
