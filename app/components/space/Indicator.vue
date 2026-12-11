<script lang="ts" setup>
import type { DropdownMenuItem } from '#ui/types'
import { useSpaceSharing } from '../../composables/useSpaceSharing'

const { variant } = defineProps<{
  /** `mobile` inverts the colours for the primary top bar; `icon` hides the
      Space name for the shell rail. */
  variant?: 'mobile' | 'icon' | null
}>()
const isIcon = computed(() => variant === 'icon')
const spacesStore = useSpacesStore()
const { t } = useI18n()
const toast = useToast()
const { openConfirmation } = useConfirmation()
const { isDesktop } = useDeviceType()
// Leaving can start outside the dialog (the more menu), so this component only
// borrows the action; everything the dialog renders it loads itself.
const { leaveSpace } = useSpaceSharing()

const isSelectorOpen = ref(false)
const isEditOpen = ref(false)
const isDeleteOpen = ref(false)
const isShareOpen = ref(false)
const shareDangerOpen = ref(false)

const currentSpace = computed(() => spacesStore.currentSpace)
const kind = computed(() =>
  currentSpace.value ? spacesStore.spaceKind(currentSpace.value.id) : null
)
const isShared = computed(() =>
  currentSpace.value ? spacesStore.isSpaceShared(currentSpace.value.id) : false
)
const pendingRequests = computed(() =>
  currentSpace.value ? spacesStore.pendingRequestsFor(currentSpace.value.id) : 0
)

// A member cannot rename or recolour: the metadata is sealed on the server.
const canEdit = computed(() => kind.value === 'owner')
const canShare = computed(() => kind.value === 'owner' || kind.value === 'member')

// A member always leaves; an owner or a read-only copy needs another Space to
// land on, so the last one stays.
const deleteAllowed = computed(() => kind.value === 'member' || spacesStore.spaces.length > 1)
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
      icon: 'i-tabler-pencil',
      onClick: () => {
        isEditOpen.value = true
      }
    })
  }

  if (canShare.value) {
    items.push({
      label: kind.value === 'member' ? t('sharing.tabs.members') : t('share'),
      icon: 'i-tabler-users',
      onClick: () => {
        void openShare(false)
      }
    })
  }

  items.push({
    label: deleteLabel.value,
    icon: kind.value === 'member' ? 'i-tabler-logout' : 'i-tabler-trash',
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
function openShare(danger = false) {
  if (!currentSpace.value) return
  shareDangerOpen.value = danger
  isShareOpen.value = true
}

async function handleDeleteLocalCopy() {
  const target = currentSpace.value
  if (!target) return

  const confirmed = await openConfirmation({
    title: t('spaces.read_only.delete_local'),
    description: t('spaces.read_only.delete_local_confirm'),
    confirmMessage: t('spaces.read_only.delete_local')
  })
  if (!confirmed) return
  await spacesStore.deleteLocalCopy(target.id)
}

async function handleDelete() {
  if (!deleteAllowed.value) return

  if (kind.value === 'member') {
    const target = currentSpace.value
    if (target) await leaveSpace(target)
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
  const target = currentSpace.value
  if (!target) return

  await spacesStore.removeSpace(target.id)

  const toastInstance = toast.add({
    title: t('contexts.deleted'),
    icon: 'i-tabler-trash',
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
  <div
    class="flex min-w-0 items-center gap-1"
    :class="isIcon ? 'flex-col items-stretch' : undefined"
  >
    <UiPopover v-model="isSelectorOpen" :class="isIcon ? 'w-full' : 'min-w-0 flex-1'">
      <button
        type="button"
        class="flex justify-center gap-2 p-2 hover:bg-inverted/10 transition-color duration-200 rounded-xl"
        :class="
          isIcon ? 'w-full text-inverted' : variant === 'mobile' ? 'text-inverted' : 'text-default'
        "
        :aria-label="isIcon && currentSpace ? currentSpace.name : $t('contexts.selector_title')"
        :title="isIcon && currentSpace ? currentSpace.name : $t('contexts.selector_title')"
      >
        <span v-if="!isIcon" class="flex-1 text-left truncate font-bold">
          {{ currentSpace?.name }}
        </span>
        <span
          v-if="pendingRequests > 0"
          class="rounded-full bg-primary text-inverted text-xs px-2 py-0.5 shrink-0"
          :aria-label="$t('spaces.pending_requests', { count: pendingRequests })"
        >
          {{ pendingRequests }}
        </span>
      </button>
      <template #content>
        <SpaceSelector :class="isDesktop ? 'w-72' : 'w-full'" @select="handleSelect" />
      </template>
    </UiPopover>

    <UiMenu v-if="currentSpace" :items="menuItems" :class="isIcon ? 'w-full' : 'shrink-0'">
      <UButton
        variant="ghost"
        color="neutral"
        size="lg"
        icon="i-tabler-dots-vertical"
        :aria-label="$t('spaces.more_actions')"
        :title="$t('spaces.more_actions')"
        :class="isIcon || variant === 'mobile' ? 'text-inverted' : 'text-default'"
      />
    </UiMenu>

    <SpaceEditDialog v-if="currentSpace" v-model="isEditOpen" :space="currentSpace" />
    <SpaceDeleteDialog
      v-if="currentSpace"
      v-model="isDeleteOpen"
      :space-name="currentSpace.name"
      @confirm="handleDeleteConfirmed"
    />
    <ShareDialog
      v-if="currentSpace"
      v-model="isShareOpen"
      :space="currentSpace"
      :danger-open="shareDangerOpen"
    />
  </div>
</template>
