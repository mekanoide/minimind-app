<script setup lang="ts">
import type { Space } from '../../types/v6'
import { useSpaceSharing } from '../composables/useSpaceSharing'

const { t } = useI18n()
const router = useRouter()
const spacesStore = useSpacesStore()
const toast = useToast()
const { openConfirmation } = useConfirmation()
const { leaveSpace } = useSpaceSharing()

const orderedSpaces = computed(() =>
  [...spacesStore.spaces].toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0))
)

const editingId = ref<string | null>(null)
const draftName = ref('')
const draftColor = ref('')
const canSave = computed(() => draftName.value.trim().length > 0)

const deleteTarget = ref<Space | null>(null)
const isDeleteOpen = ref(false)

const shareTarget = ref<Space | null>(null)
const isShareOpen = ref(false)
const shareDangerOpen = ref(false)

function goBack(): void {
  if (import.meta.client && window.history.length > 1) {
    router.back()
    return
  }
  void navigateTo('/documents')
}

function badgeFor(space: Space): { icon: string; label: string } | null {
  const kind = spacesStore.spaceKind(space.id)
  if (kind === 'read_only') {
    return { icon: 'i-iconoven-lock', label: t('spaces.badge.read_only') }
  }
  if (kind === 'member') {
    return { icon: 'i-iconoven-users', label: t('spaces.badge.member') }
  }
  return null
}

function canEdit(space: Space): boolean {
  return spacesStore.spaceKind(space.id) === 'owner'
}

function canShare(space: Space): boolean {
  const kind = spacesStore.spaceKind(space.id)
  return kind === 'owner' || kind === 'member'
}

/** A member always leaves; an owner or a read-only copy needs another Space to land on. */
function deleteAllowed(space: Space): boolean {
  const kind = spacesStore.spaceKind(space.id)
  return kind === 'member' || spacesStore.spaces.length > 1
}

function deleteLabel(space: Space): string {
  const kind = spacesStore.spaceKind(space.id)
  if (kind === 'member') return t('sharing.members.leave')
  if (kind === 'read_only') return t('spaces.read_only.delete_local')
  return t('contexts.delete')
}

function deleteIcon(space: Space): string {
  return spacesStore.spaceKind(space.id) === 'member'
    ? 'i-iconoven-log-out'
    : 'i-iconoven-trash'
}

function startEdit(space: Space): void {
  if (!canEdit(space)) return
  editingId.value = space.id
  draftName.value = space.name
  draftColor.value = space.color
}

function cancelEdit(): void {
  editingId.value = null
  draftName.value = ''
  draftColor.value = ''
}

async function saveEdit(space: Space): Promise<void> {
  if (editingId.value !== space.id || !canSave.value) return
  await spacesStore.updateSpace({
    id: space.id,
    name: draftName.value.trim(),
    color: draftColor.value
  })
  if (editingId.value === space.id) cancelEdit()
}

function openShare(space: Space, danger = false): void {
  shareTarget.value = space
  shareDangerOpen.value = danger
  isShareOpen.value = true
}

async function handleDeleteLocalCopy(space: Space): Promise<void> {
  const confirmed = await openConfirmation({
    title: t('spaces.read_only.delete_local'),
    description: t('spaces.read_only.delete_local_confirm'),
    confirmMessage: t('spaces.read_only.delete_local')
  })
  if (!confirmed) return
  await spacesStore.deleteLocalCopy(space.id)
}

async function handleDelete(space: Space): Promise<void> {
  if (!deleteAllowed(space)) return

  const kind = spacesStore.spaceKind(space.id)
  if (kind === 'member') {
    await leaveSpace(space)
    return
  }
  if (kind === 'read_only') {
    await handleDeleteLocalCopy(space)
    return
  }
  if (spacesStore.isSpaceShared(space.id)) {
    openShare(space, true)
    return
  }
  deleteTarget.value = space
  isDeleteOpen.value = true
}

async function handleDeleteConfirmed(): Promise<void> {
  const target = deleteTarget.value
  if (!target) return
  deleteTarget.value = null

  await spacesStore.removeSpace(target.id)

  const toastInstance = toast.add({
    title: t('contexts.deleted'),
    icon: 'i-iconoven-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await spacesStore.restoreSpace(target.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}
</script>

<template>
  <div class="space-y-8 max-w-4xl mx-auto">
    <header class="space-y-2">
      <UButton
        variant="ghost"
        color="neutral"
        icon="i-iconoven-arrow-left"
        :label="t('back')"
        class="-ml-2"
        @click="goBack"
      />
      <h1 class="text-2xl font-bold">{{ t('manage_spaces') }}</h1>
    </header>

    <ul class="flex flex-col gap-2">
      <li
        v-for="space in orderedSpaces"
        :key="space.id"
        class="rounded-xl border border-default p-2"
      >
        <div v-if="editingId === space.id" class="space-y-4 p-2">
          <UInput
            v-model="draftName"
            size="xl"
            class="w-full"
            type="text"
            autofocus
            :maxlength="32"
            autocomplete="off"
            :aria-label="t('contexts.context_name')"
            @keydown.enter.prevent="saveEdit(space)"
            @keydown.esc.prevent="cancelEdit"
          />
          <div class="space-y-2">
            <h4 class="text-sm font-bold text-muted">{{ t('contexts.pick_color') }}</h4>
            <SpaceColorPicker :selected="draftColor" @select="draftColor = $event" />
          </div>
          <footer class="flex flex-wrap gap-2">
            <UButton
              variant="outline"
              color="neutral"
              size="xl"
              icon="i-iconoven-close"
              :label="t('cancel')"
              @click="cancelEdit"
            />
            <UButton
              color="primary"
              size="xl"
              icon="i-iconoven-check"
              :label="t('save')"
              :disabled="!canSave"
              @click="saveEdit(space)"
            />
          </footer>
        </div>
        <div v-else class="flex items-center gap-2">
          <div
            class="w-5 h-5 rounded-xl shrink-0"
            :style="{ backgroundColor: `var(--color-context-${space.color})` }"
          />
          <span class="flex-1 truncate">{{ space.name }}</span>
          <span v-if="badgeFor(space)" class="flex items-center gap-1 text-xs shrink-0">
            <UIcon :name="badgeFor(space)!.icon" size="24" />
            {{ badgeFor(space)!.label }}
          </span>
          <UButton
            v-if="canEdit(space)"
            variant="ghost"
            color="neutral"
            icon="i-iconoven-pencil"
            :aria-label="t('edit')"
            :title="t('edit')"
            @click="startEdit(space)"
          />
          <UButton
            v-if="canShare(space)"
            variant="ghost"
            color="neutral"
            icon="i-iconoven-users"
            :aria-label="t('share')"
            :title="t('share')"
            @click="openShare(space)"
          />
          <UButton
            variant="ghost"
            color="neutral"
            :icon="deleteIcon(space)"
            :aria-label="deleteLabel(space)"
            :title="deleteLabel(space)"
            :disabled="!deleteAllowed(space)"
            @click="handleDelete(space)"
          />
        </div>
      </li>
    </ul>

    <SpaceDeleteDialog
      v-if="deleteTarget"
      v-model="isDeleteOpen"
      :space-name="deleteTarget.name"
      @confirm="handleDeleteConfirmed"
    />
    <ShareDialog
      v-if="shareTarget"
      v-model="isShareOpen"
      :space="shareTarget"
      :danger-open="shareDangerOpen"
    />
  </div>
</template>
