<script setup lang="ts">
/**
 * Always-visible capture line for the dashboard header. The Markdown body is
 * the line itself; the title, labels and the create action are only revealed
 * once there is something to store. Presentation only: it emits the payload and
 * the page decides what to create.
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

/** What the composer hands to the page, whether it stays or expands. */
interface ComposerPayload {
  title: string
  content: string
  labels: string[]
}

const emit = defineEmits<{
  (e: 'create', payload: ComposerPayload): void
  /** Same draft, but the page should open the note instead of staying. */
  (e: 'expand', payload: ComposerPayload): void
}>()

const draftStore = useComposerDraftStore()
const { title, content, labels } = storeToRefs(draftStore)
watch(() => props.draftKey, (key) => draftStore.begin(key), { immediate: true })

const contentEditor = useTemplateRef<{ focusStart: () => void } | null>(
  'contentEditor'
)

/** The panel opens once there is something worth saving. */
const isExpanded = computed(
  () =>
    content.value.trim().length > 0 ||
    title.value.trim().length > 0 ||
    labels.value.length > 0
)

const canSubmit = computed(
  () =>
    !props.disabled &&
    (content.value.trim().length > 0 || title.value.trim().length > 0)
)

function focusContent(): void {
  if (props.disabled) return
  contentEditor.value?.focusStart()
}

function handleTitleKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.key !== 'Enter') return
  event.preventDefault()
  if (event.shiftKey) {
    focusContent()
    return
  }
  void handleSubmit()
}

/**
 * Must be caught before tiptap sees it: `Mod-Enter` inside the body would
 * otherwise insert a paragraph before the note is created.
 */
function handleContentKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    event.stopPropagation()
    void handleSubmit()
  }
}

const draft = computed<ComposerPayload>(() => ({
  title: title.value.trim(),
  content: content.value,
  labels: [...labels.value]
}))

function reset(): void {
  draftStore.clear()
}

async function handleSubmit(): Promise<void> {
  if (!canSubmit.value) return
  emit('create', draft.value)
  reset()
  await nextTick()
  focusContent()
}

/**
 * Persisting and opening is the page's job; the draft leaves with the event.
 * No refocus: the page is about to show the note itself.
 */
function handleExpand(): void {
  if (!canSubmit.value) return
  emit('expand', draft.value)
  reset()
}
</script>

<template>
  <div
    class="rounded-2xl border border-default bg-elevated/40 transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40"
    :class="disabled ? 'opacity-60 cursor-not-allowed' : ''"
    :title="disabled ? $t('spaces.badge.read_only') : undefined"
    @click.self="focusContent"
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
        icon="i-mingcute-fullscreen-2-line"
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
      class="composer-editor px-3 py-2"
      @click.self="focusContent"
      @keydown.capture="handleContentKeydown"
    >
      <MarkdownEditor
        ref="contentEditor"
        v-model="content"
        :autofocus="false"
        :editable="!disabled"
        :insert-menu="false"
        :placeholder="contentPlaceholder"
      />
    </div>
    <div
      v-if="isExpanded"
      class="flex flex-wrap items-center gap-2 border-t border-default p-2"
    >
      <LabelSelectionButton v-model="labels" />
      <LabelList :labels="labels" />
      <div class="ms-auto flex items-center gap-2">
        <UButton
          size="lg"
          :label="$t('create')"
          :disabled="!canSubmit"
          @click="handleSubmit"
        />
        <UButton
          icon="i-mingcute-close-line"
          variant="ghost"
          color="neutral"
          size="lg"
          :aria-label="$t('cancel')"
          @click="reset"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.composer-editor :deep(.tiptap) {
  min-height: 1.5rem;
  max-height: 16rem;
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
