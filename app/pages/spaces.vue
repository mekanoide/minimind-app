<script setup lang="ts">
import type { Space } from '../../types/v6'
import { MAX_SPACES } from '../constants/spaces'
import { useSpaceSharing } from '../composables/useSpaceSharing'
import { useUndoableDeleteToast } from '../composables/useUndoableDeleteToast'

const { t } = useI18n()
const router = useRouter()
const spacesStore = useSpacesStore()
const { showUndoableDelete } = useUndoableDeleteToast()
const { openConfirmation } = useConfirmation()
const { leaveSpace } = useSpaceSharing()

const orderedSpaces = computed(() =>
  [...spacesStore.spaces].toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0))
)

const openColorId = ref<string | null>(null)
const isAdding = ref(false)
const canAddSpace = computed(() => spacesStore.spaces.length < MAX_SPACES)

const deleteTarget = ref<Space | null>(null)
const isDeleteOpen = ref(false)

const shareTarget = ref<Space | null>(null)
const isShareOpen = ref(false)

function goBack(): void {
  if (import.meta.client && window.history.length > 1) {
    router.back()
    return
  }
  void navigateTo('/documents')
}

function badgeFor(space: Space): { icon: string; text: string; label: string } | null {
  const kind = spacesStore.spaceKind(space.id)
  if (kind === 'read_only') {
    const label = t('spaces.badge.read_only')
    return { icon: 'i-iconoven-lock', text: label, label }
  }
  // Every published Space has its owner's membership row, so a count of one
  // is still a private Space; only another member makes it shared.
  const memberCount = spacesStore.memberCountFor(space.id)
  if (memberCount !== null && memberCount > 1) {
    return {
      icon: 'i-iconoven-user',
      text: String(memberCount),
      label: t('spaces.badge.members', { count: memberCount })
    }
  }
  if (kind === 'member') {
    const label = t('spaces.badge.member')
    return { icon: 'i-iconoven-users', text: label, label }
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

async function saveTitle(space: Space, value: string): Promise<void> {
  const name = value.trim()
  if (!name || name === space.name) return
  await spacesStore.updateSpace({ id: space.id, name })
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

function openShare(space: Space): void {
  shareTarget.value = space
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
  // Deletion is a local soft delete: the sync publishes the tombstone, so it
  // must not depend on loading the sharing dialog or reaching the server.
  deleteTarget.value = space
  isDeleteOpen.value = true
}

async function handleDeleteConfirmed(): Promise<void> {
  const target = deleteTarget.value
  if (!target) return
  deleteTarget.value = null

  await spacesStore.removeSpace(target.id)

  showUndoableDelete(t('contexts.deleted'), () => spacesStore.restoreSpace(target.id))
}
</script>

<template>
  <div class="space-y-8 max-w-4xl mx-auto py-8">
    <header class="space-y-2">
      <h1 class="text-2xl font-bold" tabindex="-1" data-page-title>{{ t('manage_spaces') }}</h1>
    </header>
    <ul class="space-y-2">
      <li
        v-for="space in orderedSpaces"
        :key="space.id"
        class="py-2 px-4 border border-default rounded-xl"
      >
        <div class="flex items-center gap-2">
          <UiPopover
            v-if="canEdit(space)"
            :label="t('contexts.pick_color')"
            :open="openColorId === space.id"
            @update:open="setColorPickerOpen(space, $event)"
          >
            <button
              type="button"
              class="w-5 h-5 rounded-xl shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :style="{ backgroundColor: `var(--color-context-${space.color}-bg)` }"
              :aria-label="`${t('contexts.pick_color')}: ${space.name}, ${t('contexts.color_name', { number: space.color })}`"
              :title="t('contexts.pick_color')"
            />
            <template #content>
              <div class="min-w-56 space-y-2 p-2">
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
          <UiEditableText
            v-if="canEdit(space)"
            :model-value="space.name"
            class="min-w-0 flex-1"
            :placeholder="t('contexts.context_name')"
            :edit-label="t('contexts.context_name')"
            :maxlength="32"
            tag="span"
            @update:model-value="saveTitle(space, $event)"
          />
          <span v-else class="min-w-0 flex-1 truncate">{{ space.name }}</span>
          <span v-if="badgeFor(space)" class="flex items-center gap-1 text-xs shrink-0">
            <UIcon :name="badgeFor(space)!.icon" size="24" aria-hidden="true" />
            <span aria-hidden="true">{{ badgeFor(space)!.text }}</span>
            <span class="sr-only">{{ badgeFor(space)!.label }}</span>
          </span>
          <UButton
            v-if="canShare(space)"
            variant="ghost"
            color="neutral"
            icon="i-iconoven-users"
            :aria-label="`${t('share')}: ${space.name}`"
            :title="`${t('share')}: ${space.name}`"
            @click="openShare(space)"
          />
          <UButton
            variant="ghost"
            color="neutral"
            :icon="deleteIcon(space)"
            :aria-label="`${deleteLabel(space)}: ${space.name}`"
            :title="`${deleteLabel(space)}: ${space.name}`"
            :disabled="!deleteAllowed(space)"
            @click="handleDelete(space)"
          />
        </div>
      </li>
    </ul>

    <footer class="flex flex-col items-start gap-2 pt-0">
      <SpaceAddInput
        v-if="isAdding"
        class="w-full"
        @created="handleSpaceCreated"
        @cancel="isAdding = false"
      />
      <UButton
        v-else
        variant="outline"
        color="neutral"
        class="mx-auto"
        size="xl"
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
    <ShareDialog v-if="shareTarget" v-model="isShareOpen" :space="shareTarget" />
  </div>
</template>
