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
    disabled?: boolean
  }>(),
  { disabled: false }
)

const emit = defineEmits<{
  (
    e: 'create',
    payload: { title: string; content: string; labels: string[] }
  ): void
}>()

const title = ref('')
const content = ref('')
const labels = ref<string[]>([])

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

function reset(): void {
  title.value = ''
  content.value = ''
  labels.value = []
}

async function handleSubmit(): Promise<void> {
  if (!canSubmit.value) return
  emit('create', {
    title: title.value.trim(),
    content: content.value,
    labels: [...labels.value]
  })
  reset()
  await nextTick()
  focusContent()
}
</script>

<template>
  <div
    class="rounded-2xl border border-default bg-elevated/40 transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40"
    :class="disabled ? 'opacity-60 cursor-not-allowed' : ''"
    :title="disabled ? $t('spaces.badge.read_only') : undefined"
    @click.self="focusContent"
  >
    <div v-if="isExpanded" class="border-b border-default">
      <UInput
        v-model="title"
        variant="none"
        size="xl"
        class="w-full"
        :placeholder="titlePlaceholder"
        :disabled="disabled"
        :aria-label="$t('title')"
        @keydown="handleTitleKeydown"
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
