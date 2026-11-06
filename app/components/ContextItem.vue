<script lang="ts" setup>
import type { Context } from '../../types/content'

const contextsStore = useContextsStore()
const { openConfirmation } = useConfirmation()
const isEditingContext = ref<boolean>(false)

const { t } = useI18n()
const { context } = defineProps<{
  context: Context
}>()

const emit = defineEmits<{
  (e: 'select'): void
  (e: 'share'): void
}>()

const kind = computed(() => contextsStore.spaceKind(context.id))
const pendingRequests = computed(() =>
  contextsStore.pendingRequestsFor(context.id)
)

const menuItems = computed(() => {
  if (kind.value === 'read_only') {
    return [
      {
        label: t('spaces.read_only.delete_local'),
        icon: 'i-mingcute-delete-line',
        onClick: async () => {
          const confirmed = await openConfirmation({
            title: t('spaces.read_only.delete_local'),
            description: t('spaces.read_only.delete_local_confirm'),
            confirmMessage: t('spaces.read_only.delete_local')
          })
          if (!confirmed) return
          await contextsStore.deleteLocalCopy(context.id)
        }
      }
    ]
  }

  const items: Array<{
    label: string
    icon: string
    onClick: () => void
  }> = []

  // A member cannot rename or recolour: the metadata is sealed on the server.
  if (kind.value === 'owner') {
    items.push({
      label: t('edit'),
      icon: 'i-mingcute-pencil-line',
      onClick: () => {
        isEditingContext.value = true
      }
    })
  }

  items.push({
    label: kind.value === 'member' ? t('sharing.tabs.members') : t('share'),
    icon: 'i-mingcute-share-2-line',
    onClick: () => {
      emit('share')
    }
  })

  // A shared owner deletes through the ShareDialog danger section; members
  // cannot delete the Space at all.
  if (kind.value === 'owner' && !contextsStore.isSpaceShared(context.id)) {
    items.push({
      label: t('delete'),
      icon: 'i-mingcute-delete-line',
      onClick: () => {
        void handleDeleteContext()
      }
    })
  }

  return items
})

const badge = computed(() => {
  if (kind.value === 'read_only') {
    return {
      icon: 'i-mingcute-lock-line',
      label: t('spaces.badge.read_only')
    }
  }
  if (kind.value === 'member') {
    return {
      icon: 'i-mingcute-share-2-line',
      label: t('spaces.badge.member')
    }
  }
  return null
})

async function handleDeleteContext() {
  await contextsStore.removeContext(context.id)

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('contexts.deleted'),
    icon: 'i-mingcute-delete-line',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await contextsStore.restoreContext(context.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

function handleSelectContext(context: Context) {
  contextsStore.setCurrentContext(context)
  emit('select')
}
function handleFinishEditingContext() {
  isEditingContext.value = false
}
</script>

<template>
  <section>
    <ContextEditionItem
      v-if="isEditingContext"
      :key="context.id"
      :context="context"
      @end="handleFinishEditingContext"
    />
    <div v-else class="flex gap-2">
      <UButton
        variant="solid"
        size="xl"
        class="flex-1 flex text-inverted items-center justify-between gap-2"
        :style="{
          backgroundColor: `var(--color-context-${context.color})`
        }"
        @click="handleSelectContext(context)"
      >
        <span class="flex-1 truncate text-left">
          {{ context.name }}
        </span>
        <span
          v-if="badge"
          class="flex items-center gap-1 text-xs shrink-0 opacity-80"
        >
          <UIcon :name="badge.icon" size="16" />
          {{ badge.label }}
        </span>
        <span
          v-if="pendingRequests > 0"
          class="rounded-full px-2 py-0.5 text-xs shrink-0 bg-inverted/20"
          :aria-label="$t('spaces.pending_requests', { count: pendingRequests })"
        >
          {{ pendingRequests }}
        </span>
        <UIcon
          v-if="context.id === contextsStore.currentContext?.id"
          name="i-mingcute-check-line"
          class="ml-auto"
          size="24"
        />
      </UButton>
      <UDropdownMenu :items="menuItems" size="xl">
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          icon="i-mingcute-more-2-line"
        />
      </UDropdownMenu>
    </div>
  </section>
</template>
