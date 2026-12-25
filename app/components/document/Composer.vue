<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'
import type { ComposerPayload } from '../../composables/useDraftComposer'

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
    /**
     * Which page owns the draft slot. The draft outlives this component (the
     * mobile and desktop layouts mount different headers), so it lives in the
     * store and the key keeps pages from sharing it.
     */
    draftKey: string
    disabled?: boolean
    /** Maximum Markdown length of the body; null leaves it unlimited. */
    contentMaxLength?: number | null
  }>(),
  { disabled: false, contentMaxLength: null }
)

const emit = defineEmits<{
  /** Autosave tick: the page creates the note, or updates the one it created. */
  (e: 'save', payload: ComposerPayload): void
  /** The user finished the draft. An empty payload means the note is dropped. */
  (e: 'close', payload: ComposerPayload): void
  /** Same draft, but the page should open the note instead of staying. */
  (e: 'expand', payload: ComposerPayload): void
}>()

const draftStore = useComposerDraftStore()
const { title, content, labels } = storeToRefs(draftStore)
watch(
  () => props.draftKey,
  (key) => draftStore.begin(key),
  { immediate: true }
)

/**
 * The editor refuses to grow past the limit, but a draft restored from a
 * previous session can already be longer: clamp it before it is emitted.
 */
watch(
  content,
  (value) => {
    const maxLength = props.contentMaxLength
    if (maxLength === null || maxLength === undefined) return
    if (value.length > maxLength) content.value = value.slice(0, maxLength)
  },
  { immediate: true }
)

const contentEditor = useTemplateRef<{ focusStart: () => void } | null>('contentEditor')
const section = useTemplateRef<HTMLElement>('section')

const hasContent = computed(() => content.value.trim().length > 0 || title.value.trim().length > 0)
const hasDraft = computed(() => hasContent.value || labels.value.length > 0)

/** Remembers that the panel opened, so erasing mid-edit does not collapse it. */
const wasExpanded = ref(false)
watch(
  hasDraft,
  (value) => {
    if (value) wasExpanded.value = true
  },
  { immediate: true }
)

const isFocused = ref(false)

/** The panel opens once there is something worth saving and stays open while editing. */
const isExpanded = computed(() => hasDraft.value || (isFocused.value && wasExpanded.value))

const canSubmit = computed(() => !props.disabled && hasContent.value)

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
  labels: [...labels.value]
}))

/**
 * Long enough to coalesce a burst of typing, short enough that the card is in
 * the list before the user looks for it.
 */
const SAVE_DELAY_MS = 600

const { start: scheduleSave, stop: cancelSave } = useTimeoutFn(
  () => {
    if (canSubmit.value) emit('save', draft.value)
  },
  SAVE_DELAY_MS,
  { immediate: false }
)

function flushSave(): void {
  cancelSave()
  if (canSubmit.value) emit('save', draft.value)
}

watch(
  [title, content, labels],
  () => {
    cancelSave()
    if (canSubmit.value) scheduleSave()
  },
  { deep: true }
)

/* A breakpoint swap unmounts this instance: the last keystrokes must not wait
   for the next mount to reach the note. */
onBeforeUnmount(flushSave)

/** Prevents the blur caused by closing from emitting a second `close`. */
let isClosing = false

function unfocusComposer(): void {
  const active = document.activeElement
  if (active instanceof HTMLElement) active.blur()
}

function handleFocusIn(): void {
  isFocused.value = true
}

/**
 * Focus leaving the whole composer — not a move between its own fields, which
 * would close the panel every time the user clicks the title.
 */
function handleFocusOut(event: FocusEvent): void {
  if (isClosing) return

  const next = event.relatedTarget as Node | null
  if (next && section.value?.contains(next)) return

  isFocused.value = false
  if (!hasDraft.value) wasExpanded.value = false

  /* Nothing worth keeping: the page drops the note the draft had created. */
  if (!canSubmit.value) {
    emit('close', draft.value)
    return
  }

  flushSave()
}

function handleClose(): void {
  if (isClosing) return
  isClosing = true
  cancelSave()
  emit('close', draft.value)
  draftStore.clear()
  isFocused.value = false
  wasExpanded.value = false
  unfocusComposer()
  void nextTick(() => {
    isClosing = false
  })
}

function handleEscape(event: KeyboardEvent): void {
  event.preventDefault()
  event.stopPropagation()
  handleClose()
}

/**
 * Persisting and opening is the page's job; the draft leaves with the event.
 * No refocus: the page is about to show the note itself.
 */
function handleExpand(): void {
  if (!canSubmit.value) return
  cancelSave()
  emit('expand', draft.value)
  draftStore.clear()
  isFocused.value = false
  wasExpanded.value = false
}

/** The global capture shortcut focuses the same field a click would. */
defineExpose({ focus: focusContent })
</script>

<template>
  <Transition name="fade">
    <div v-if="isExpanded" class="fixed inset-0 z-20 bg-default/20 backdrop-blur-sm"></div>
  </Transition>
  <div class="w-full mx-auto max-w-4xl relative min-h-16">
    <section
      ref="section"
      class="absolute left-0 top-0 right-0 rounded-xl ring ring-default transition-[border-color,box-shadow] duration-200 focus-within:ring-2 focus-within:ring-primary z-30 bg-default"
      :class="{
        'opacity-60 cursor-not-allowed': disabled,
        'shadow-xl': isExpanded
      }"
      :title="disabled ? $t('spaces.badge.read_only') : undefined"
      @focusin="handleFocusIn"
      @focusout="handleFocusOut"
      @keydown.escape="handleEscape"
    >
      <div v-if="isExpanded" class="flex items-center border-b border-default pe-1">
        <UInput
          v-model="title"
          variant="none"
          size="xl"
          class="composer-title min-w-0 flex-1 font-bold"
          :placeholder="$t('title_placeholder')"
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
          :label="$t('editor.content')"
          :placeholder="$t('add_placeholder')"
          :autofocus="false"
          :editable="!disabled"
          :max-length="contentMaxLength"
        />
      </div>
      <div v-if="isExpanded" class="flex flex-wrap items-center gap-2 border-t border-default p-2">
        <LabelSelectionButton v-model="labels" />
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
  </div>
</template>

<style scoped>
/*
 * The section draws a single focus ring for the whole composer, so the title
 * field must not draw a second border of its own when focused.
 */
.composer-title :deep(input:focus-visible) {
  outline: none;
}

.composer-editor :deep(.tiptap) {
  min-block-size: 1.5rem;
  max-block-size: 50dvh;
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
