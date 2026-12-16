<script setup lang="ts">
import type { Space } from '../../types/v6'
import { MAX_SPACES } from '../constants/spaces'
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
const openColorId = ref<string | null>(null)
const isAdding = ref(false)
const canAddSpace = computed(() => spacesStore.spaces.length < MAX_SPACES)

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
  return spacesStore.spaceKind(space.id) === 'member' ? 'i-iconoven-log-out' : 'i-iconoven-trash'
}

function startEditTitle(space: Space): void {
  if (!canEdit(space)) return
  editingId.value = space.id
  draftName.value = space.name
}

function cancelEditTitle(): void {
  editingId.value = null
  draftName.value = ''
}

async function saveTitle(space: Space): Promise<void> {
  if (editingId.value !== space.id) return
  const name = draftName.value.trim()
  const id = space.id
  cancelEditTitle()
  if (!name || name === space.name) return
  await spacesStore.updateSpace({ id, name })
}

function startAddSpace(): void {
  if (!canAddSpace.value) return
  isAdding.value = true
}

function handleSpaceCreated(): void {
  isAdding.value = false
}

function setColorPickerOpen(space: Space, open: boolean): void {
  if (open) {
    openColorId.value = space.id
    return
  }
  if (openColorId.value === space.id) openColorId.value = null
}

async function changeColor(space: Space, color: string): Promise<void> {
  openColorId.value = null
  if (!canEdit(space) || color === space.color) return
  await spacesStore.updateSpace({ id: space.id, color })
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
      <h1 class="text-2xl font-bold">{{ t('manage_spaces') }}</h1>
    </header>
    <ul>
      <li
        v-for="space in orderedSpaces"
        :key="space.id"
        class="p-2 py-4 border-b border-default last:border-0"
      >
        <div class="flex items-center gap-2">
          <UiPopover
            v-if="canEdit(space)"
            :open="openColorId === space.id"
            @update:open="setColorPickerOpen(space, $event)"
          >
            <button
              type="button"
              class="w-5 h-5 rounded-xl shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :style="{ backgroundColor: `var(--color-context-${space.color}-bg)` }"
              :aria-label="t('contexts.pick_color')"
              :title="t('contexts.pick_color')"
            />
            <template #content>
              <div class="w-56 space-y-2 p-2">
                <h2 class="text-sm font-bold text-muted">{{ t('contexts.pick_color') }}</h2>
                <SpaceColorPicker :selected="space.color" @select="changeColor(space, $event)" />
              </div>
            </template>
          </UiPopover>
          <div
            v-else
            class="w-5 h-5 rounded-xl shrink-0"
            :style="{ backgroundColor: `var(--color-context-${space.color}-bg)` }"
          />
          <UInput
            v-if="editingId === space.id"
            v-model="draftName"
            size="lg"
            class="min-w-0 flex-1"
            type="text"
            autofocus
            :maxlength="32"
            autocomplete="off"
            :aria-label="t('contexts.context_name')"
            @keydown.enter.prevent="saveTitle(space)"
            @keydown.esc.prevent="cancelEditTitle"
            @blur="saveTitle(space)"
          />
          <button
            v-else-if="canEdit(space)"
            type="button"
            class="min-w-0 flex-1 truncate text-left cursor-text"
            @click="startEditTitle(space)"
          >
            {{ space.name }}
          </button>
          <span v-else class="min-w-0 flex-1 truncate">{{ space.name }}</span>
          <span v-if="badgeFor(space)" class="flex items-center gap-1 text-xs shrink-0">
            <UIcon :name="badgeFor(space)!.icon" size="24" />
            {{ badgeFor(space)!.label }}
          </span>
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

    <footer class="flex flex-col items-start gap-2 p-2 pt-0">
      <SpaceAddInput
        v-if="isAdding"
        class="w-full max-w-sm"
        @created="handleSpaceCreated"
        @cancel="isAdding = false"
      />
      <UButton
        v-else
        variant="outline"
        color="neutral"
        size="lg"
        icon="i-iconoven-plus"
        :label="$t('contexts.new_context')"
        :disabled="!canAddSpace"
        @click="startAddSpace"
      />
    </footer>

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
