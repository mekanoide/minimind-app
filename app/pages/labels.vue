<script setup lang="ts">
import type { Label } from '../../types/v6'

const { t } = useI18n()
const router = useRouter()
const labelsStore = useLabelsStore()
const spacesStore = useSpacesStore()
const toast = useToast()
const { openConfirmation } = useConfirmation()

/** A read-only Space copies the labels but cannot change them. */
const canManage = computed(() => !spacesStore.isCurrentSpaceReadOnly)
const spaceName = computed(() => spacesStore.currentSpace?.name ?? '')

const sortedLabels = computed<Label[]>(() =>
  [...labelsStore.labels].sort((a, b) => {
    const used = (labelsStore.labelUsage[b.id] ?? 0) - (labelsStore.labelUsage[a.id] ?? 0)
    if (used !== 0) return used
    return a.name.localeCompare(b.name)
  })
)

onMounted(() => {
  labelsStore.refreshLabelUsage()
})

const editingId = ref<string | null>(null)
const draftName = ref('')

function goBack(): void {
  if (import.meta.client && window.history.length > 1) {
    router.back()
    return
  }
  void navigateTo('/documents')
}

function usageOf(id: string): number {
  return labelsStore.labelUsage[id] ?? 0
}

/** Clicking a row turns its name into an input; the trash appears next to it. */
function startEditing(label: Label): void {
  if (!canManage.value) return
  editingId.value = label.id
  draftName.value = label.name
}

function cancelEditing(): void {
  editingId.value = null
  draftName.value = ''
}

function isDuplicate(name: string, id: string): boolean {
  const normalized = name.trim().toLowerCase()
  return labelsStore.labels.some(
    (label) => label.id !== id && label.name.toLowerCase() === normalized
  )
}

/** Enter or blur commits, Escape discards. Clicking the trash skips the blur. */
async function submitRename(label: Label): Promise<void> {
  if (editingId.value !== label.id) return

  const name = draftName.value.trim()
  if (!name) {
    cancelEditing()
    return
  }
  if (isDuplicate(name, label.id)) {
    toast.add({
      title: t('label_name_duplicate'),
      icon: 'i-iconoven-alert-triangle'
    })
    return
  }

  await labelsStore.renameLabel(label.id, name)
  // Clicking another row starts its own edit before this await settles, so only
  // close if this row is still the one being edited.
  if (editingId.value === label.id) cancelEditing()
}

/** Deletion is undoable: the label row is soft-deleted, not destroyed. */
async function requestDelete(label: Label): Promise<void> {
  cancelEditing()

  const count = usageOf(label.id)
  const confirmed = await openConfirmation({
    title: t('label_delete_title', { name: label.name }),
    description: count > 0 ? t('label_delete_used', { count }) : t('label_delete_unused'),
    confirmMessage: t('delete')
  })
  if (!confirmed) return

  await labelsStore.removeLabel(label.id)

  const toastInstance = toast.add({
    title: t('label_deleted'),
    icon: 'i-iconoven-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await labelsStore.restoreLabel(label.id)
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
      <h1 class="text-2xl font-bold">{{ t('manage_labels') }}</h1>
      <p v-if="spaceName" class="text-muted">
        {{ t('labels_for_space', { space: spaceName }) }}
      </p>
      <p v-if="!canManage" class="text-muted">
        {{ t('spaces.read_only.banner') }}
      </p>
    </header>

    <section class="space-y-4">
      <LabelAddInput :disabled="!canManage" :autofocus="false" />
      <UiEmptyState v-if="sortedLabels.length === 0" :title="t('no_labels')" />
      <ul v-else class="flex flex-col">
        <li v-for="label in sortedLabels" :key="label.id" class="flex items-center gap-2">
          <template v-if="editingId === label.id">
            <UInput
              v-model="draftName"
              size="xl"
              class="min-w-0 flex-1 my-1"
              type="text"
              autofocus
              :maxlength="128"
              autocomplete="off"
              :aria-label="t('label_name')"
              @keydown.enter.prevent="submitRename(label)"
              @keydown.esc.prevent="cancelEditing"
              @blur="submitRename(label)"
            />
            <UButton
              variant="ghost"
              color="neutral"
              icon="i-iconoven-trash"
              :aria-label="t('delete_label')"
              :title="t('delete_label')"
              @mousedown.prevent
              @click="requestDelete(label)"
            />
          </template>
          <button
            v-else
            type="button"
            class="w-full flex items-center content-start duration-200 gap-2 rounded-lg py-2 px-2 text-left transition-colors hover:bg-elevated disabled:cursor-default disabled:hover:bg-transparent"
            :disabled="!canManage"
            @click="startEditing(label)"
          >
            <span class="truncate">{{ label.name }}</span>
            <span class="text-muted">({{ usageOf(label.id) }})</span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
