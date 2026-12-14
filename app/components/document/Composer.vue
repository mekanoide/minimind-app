<script setup lang="ts">
import type { Priority } from '../../../types/content'
import type { DocumentStatus } from '../../../types/v6'

/**
 * Always-visible capture line for the dashboard page header. The Markdown body is
 * the line itself; the title, labels and the finish action are only revealed
 * once there is something to store.
 *
 * There is no "create" action: the draft is stored as the user types, and the
 * page keeps updating the same note afterwards. Presentation only — it emits
 * the payload and the page decides which note to write and when to discard it.
 */
const props = withDefaults(
  defineProps<{
    contentPlaceholder: string
    titlePlaceholder: string
    /**
     * Which page owns the draft slot. The draft outlives this component (the
     * mobile and desktop layouts mount different headers), so it lives in the
     * store and the key keeps pages from sharing it.
     */
    draftKey: string
    disabled?: boolean
  }>(),
  { disabled: false }
)

/** What the composer hands to the page. */
interface ComposerPayload {
  title: string
  content: string
  labels: string[]
  status: DocumentStatus
  priority: Priority
  due: number | null
}

const emit = defineEmits<{
  /** Autosave tick: the page creates the note, or updates the one it created. */
  (e: 'save', payload: ComposerPayload): void
  /** The user finished the draft. An empty payload means the note is dropped. */
  (e: 'close', payload: ComposerPayload): void
  /** Same draft, but the page should open the note instead of staying. */
  (e: 'expand', payload: ComposerPayload): void
}>()

const draftStore = useComposerDraftStore()
const { title, content, labels, status, priority, due } = storeToRefs(draftStore)
watch(
  () => props.draftKey,
  (key) => draftStore.begin(key),
  { immediate: true }
)

const contentEditor = useTemplateRef<{ focusStart: () => void } | null>('contentEditor')
const section = useTemplateRef<HTMLElement>('section')

/** The panel opens once there is something worth saving. */
const isExpanded = computed(
  () =>
    content.value.trim().length > 0 ||
    title.value.trim().length > 0 ||
    labels.value.length > 0 ||
    status.value !== null ||
    priority.value !== null ||
    due.value !== null
)

const canSubmit = computed(
  () => !props.disabled && (content.value.trim().length > 0 || title.value.trim().length > 0)
)

function focusContent(): void {
  if (props.disabled) return
  contentEditor.value?.focusStart()
}

function handleTitleKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.key !== 'Enter') return
  event.preventDefault()
  focusContent()
}

/**
 * Must be caught before tiptap sees it: `Mod-Enter` inside the body would
 * otherwise insert a paragraph before the draft is finished.
 */
function handleContentKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    event.stopPropagation()
    handleClose()
  }
}

const draft = computed<ComposerPayload>(() => ({
  title: title.value.trim(),
  content: content.value,
  labels: [...labels.value],
  status: status.value,
  priority: priority.value,
  due: due.value
}))

/**
 * Long enough to coalesce a burst of typing, short enough that the card is in
 * the list before the user looks for it.
 */
const SAVE_DELAY_MS = 600
let saveTimer: ReturnType<typeof setTimeout> | undefined

function scheduleSave(): void {
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (!canSubmit.value) return
  saveTimer = setTimeout(() => emit('save', draft.value), SAVE_DELAY_MS)
}

function flushSave(): void {
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (canSubmit.value) emit('save', draft.value)
}

watch([title, content, labels, status, priority, due], scheduleSave, { deep: true })

/* A breakpoint swap unmounts this instance: the last keystrokes must not wait
   for the next mount to reach the note. */
onBeforeUnmount(flushSave)

/**
 * Focus leaving the whole composer — not a move between its own fields, which
 * would close the panel every time the user clicks the title.
 */
function handleFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && section.value?.contains(next)) return

  /* Nothing worth keeping: the page drops the note the draft had created. */
  if (!canSubmit.value) {
    emit('close', draft.value)
    return
  }

  flushSave()
}

function reset(): void {
  draftStore.clear()
}

function handleClose(): void {
  clearTimeout(saveTimer)
  saveTimer = undefined
  emit('close', draft.value)
  reset()
}

/**
 * Persisting and opening is the page's job; the draft leaves with the event.
 * No refocus: the page is about to show the note itself.
 */
function handleExpand(): void {
  if (!canSubmit.value) return
  clearTimeout(saveTimer)
  saveTimer = undefined
  emit('expand', draft.value)
  reset()
}

/** The global capture shortcut focuses the same field a click would. */
defineExpose({ focus: focusContent })
</script>

<template>
  <section
    ref="section"
    class="rounded-2xl border border-default bg-elevated/40 transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40"
    :class="disabled ? 'opacity-60 cursor-not-allowed' : ''"
    :title="disabled ? $t('spaces.badge.read_only') : undefined"
    @click.self="focusContent"
    @focusout="handleFocusOut"
  >
    <div v-if="isExpanded" class="flex items-center border-b border-default pe-1">
      <UInput
        v-model="title"
        variant="none"
        size="xl"
        class="min-w-0 flex-1"
        :placeholder="titlePlaceholder"
        :disabled="disabled"
        :aria-label="$t('title')"
        @keydown="handleTitleKeydown"
      />
      <UButton
        icon="i-iconoven-maximize"
        variant="ghost"
        color="neutral"
        size="lg"
        class="shrink-0"
        :disabled="!canSubmit"
        :aria-label="$t('open_full_screen')"
        @click="handleExpand"
      />
    </div>
    <div
      class="composer-editor p-4"
      @click.self="focusContent"
      @keydown.capture="handleContentKeydown"
    >
      <EditorMarkdown
        ref="contentEditor"
        v-model="content"
        :autofocus="false"
        :editable="!disabled"
        :placeholder="contentPlaceholder"
      />
    </div>
    <div v-if="isExpanded" class="flex flex-wrap items-center gap-2 border-t border-default p-2">
      <LabelSelectionButton v-model="labels" />
      <!-- <LabelChips :labels="labels" /> -->
      <DocumentStatusSelectionButton
        v-model:status="status"
        v-model:priority="priority"
        v-model:due="due"
        :disabled="disabled"
      />
      <div class="ms-auto flex items-center gap-2">
        <UButton
          variant="outline"
          color="neutral"
          size="lg"
          :label="$t('close')"
          @click="handleClose"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.composer-editor :deep(.tiptap) {
  min-block-size: 1.5rem;
  max-block-size: 16rem;
  overflow-y: auto;
}

/*
 * The placeholder is absolutely positioned, so a wrapping one paints a second
 * line outside the one-line box and the scroll container above clips it
 * mid-word. Keep it to its own line.
 */
.composer-editor :deep(.is-editor-empty:first-child::before) {
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
