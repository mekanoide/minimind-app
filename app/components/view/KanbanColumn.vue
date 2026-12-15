<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import type { DocumentSummary } from '../../../types/v6'
import type { BoardStatus } from '../../constants/board'

const props = withDefaults(
  defineProps<{
    status: BoardStatus
    title: string
    documents: DocumentSummary[]
    readonly?: boolean
    sortable?: boolean
  }>(),
  { readonly: false, sortable: true }
)

const emit = defineEmits<{
  (event: 'reorder', status: BoardStatus, ids: string[]): void
  (event: 'open', document: DocumentSummary): void
  (event: 'details', document: DocumentSummary): void
  (event: 'status', document: DocumentSummary, status: BoardStatus): void
  (event: 'create', status: BoardStatus, title: string): void
}>()

const { t } = useI18n()

/**
 * Inline capture at the top of the column, opened from the header's + button.
 * The title is all the Board asks for: the Document opens on its page once the
 * card exists, so the body and the labels are written there. Kept open after a
 * create, like a stack of cards, and dismissed with Escape or as soon as focus
 * moves outside it (Tab, click away).
 */
const isAdding = ref(false)
/** Not `title`: that name is the column heading, and a local ref would shadow it. */
const draftTitle = ref('')
const titleInput = useTemplateRef<{ inputRef?: HTMLInputElement }>('titleInput')
const capture = useTemplateRef<HTMLElement | null>('capture')

const canCreate = computed(() => draftTitle.value.trim().length > 0)

async function openCapture(): Promise<void> {
  isAdding.value = true
  await nextTick()
  titleInput.value?.inputRef?.focus()
}

function cancelCapture(): void {
  draftTitle.value = ''
  isAdding.value = false
}

/** A blur to the capture's own buttons is not leaving the form. */
function handleCaptureFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && capture.value?.contains(next)) return
  cancelCapture()
}

function createDocument(): void {
  const trimmed = draftTitle.value.trim()
  if (!trimmed) {
    cancelCapture()
    return
  }

  emit('create', props.status, trimmed)
  draftTitle.value = ''
  void nextTick(() => titleInput.value?.inputRef?.focus())
}

/**
 * Sortable writes the dropped order into this model; the setter turns it into
 * ids and lets the Board persist positions. `documents` stays the source of
 * truth, so a failed write cannot leave a phantom order behind.
 */
const ordered = computed({
  get: () => props.documents,
  set: (rows: DocumentSummary[]) =>
    emit(
      'reorder',
      props.status,
      rows.map((row) => row.id)
    )
})
</script>

<template>
  <section
    class="relative flex h-full min-h-0 flex-col justify-start gap-2 rounded-2xl"
    :aria-label="title"
  >
    <header class="flex shrink-0 items-center gap-2">
      <h2 class="font-bold">{{ title }}</h2>
      <span class="rounded-full bg-elevated px-2 text-sm text-muted">
        {{ documents.length }}
      </span>
      <UButton
        v-if="!readonly"
        variant="ghost"
        color="neutral"
        icon="i-iconoven-plus"
        class="ms-auto shrink-0"
        :aria-label="t('views.add_document')"
        :title="t('views.add_document')"
        @click="openCapture"
      />
    </header>
    <div
      v-if="!readonly && isAdding"
      ref="capture"
      class="shrink-0"
      @focusout="handleCaptureFocusOut"
    >
      <UInput
        ref="titleInput"
        v-model="draftTitle"
        size="xl"
        class="relative z-10 w-full"
        :ui="{ base: 'pe-18', trailing: 'gap-1' }"
        :placeholder="t('title_placeholder')"
        :autofocus="true"
        autocomplete="off"
        :aria-label="t('views.add_document')"
        @keydown.enter.prevent="createDocument"
        @keydown.esc.prevent="cancelCapture"
      >
        <template #trailing>
          <!-- Not in the tab order: Tab is how the user leaves the capture.
               Prevent the click from blurring the input before it runs. -->
          <UButton
            variant="ghost"
            color="neutral"
            square
            tabindex="-1"
            icon="i-iconoven-check"
            :aria-label="t('confirm')"
            :title="t('confirm')"
            :disabled="!canCreate"
            @pointerdown.prevent
            @mousedown.prevent
            @click="createDocument"
          />
        </template>
      </UInput>
    </div>
    <VueDraggable
      v-model="ordered"
      tag="ul"
      group="board"
      class="min-h-0 flex-1 space-y-2 overflow-y-auto"
      :disabled="readonly || !sortable"
      :animation="150"
      :delay="200"
      :delay-on-touch-only="true"
      ghost-class="opacity-40"
    >
      <li v-for="document in ordered" :key="document.id">
        <ViewKanbanCard
          :document="document"
          :readonly="readonly"
          @open="emit('open', $event)"
          @details="emit('details', $event)"
          @status="(target, status) => emit('status', target, status)"
        />
      </li>
    </VueDraggable>
    <p
      v-if="documents.length === 0 && !isAdding"
      class="text-lg font-bold text-dimmed absolute top-8"
    >
      {{ t('views.no_documents') }}
    </p>
  </section>
</template>
