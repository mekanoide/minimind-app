<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import { renderMermaid } from '../../utils/mermaid'
import { normalizeMermaidSource } from '../../utils/mermaid-fence'

const props = defineProps<{ initialCode: string }>()

const open = defineModel<boolean>()

const emit = defineEmits<{
  update: [code: string]
}>()

const code = ref(normalizeMermaidSource(props.initialCode))
const error = ref(false)
const previewEl = useTemplateRef<HTMLElement>('previewEl')

/** Discards renders that resolve after the code changed again. */
let generation = 0

/**
 * Debounced: every write makes the editor render the diagram again, and a
 * Mermaid render is ~100 ms of parsing plus layout. The preview is awaited
 * first so the editor's render hits the cache instead of repeating the work.
 */
const PREVIEW_DEBOUNCE_MS = 250

/** Last source handed to the editor, so closing does not replay it. */
let emitted = normalizeMermaidSource(props.initialCode)

function emitUpdate(value: string): void {
  const source = normalizeMermaidSource(value)
  if (source === emitted) return
  emitted = source
  emit('update', source)
}

/**
 * The host drops this dialog from the tree as soon as it closes, so a change
 * still inside the debounce window is flushed here — before the state that
 * applies it is gone.
 */
const dialogOpen = computed({
  get: () => open.value ?? false,
  set: (value) => {
    if (!value) emitUpdate(code.value)
    open.value = value
  }
})

watch(open, (value) => {
  if (!value) return
  code.value = normalizeMermaidSource(props.initialCode)
  emitted = normalizeMermaidSource(props.initialCode)
  error.value = false
  nextTick(() => void renderPreview())
})

watchDebounced(
  code,
  async () => {
    await renderPreview()
    if (open.value) emitUpdate(code.value)
  },
  { debounce: PREVIEW_DEBOUNCE_MS }
)

async function renderPreview(): Promise<void> {
  const current = ++generation
  const el = previewEl.value
  // A pasted fence around the source is not part of the diagram.
  const source = normalizeMermaidSource(code.value)
  if (!open.value || !source || !el) {
    el?.replaceChildren()
    error.value = false
    return
  }
  error.value = false
  try {
    const svg = await renderMermaid(source)
    if (current !== generation || !previewEl.value) return
    previewEl.value.innerHTML = svg
  } catch {
    if (current !== generation || !previewEl.value) return
    const pre = document.createElement('pre')
    pre.className = 'mermaid-block__error'
    pre.textContent = source
    previewEl.value.replaceChildren(pre)
    error.value = true
  }
}
</script>

<template>
  <UiDialog v-model="dialogOpen" :title="$t('editor.diagram_dialog.title')">
    <div class="grid gap-3">
      <label class="grid gap-1">
        <span class="text-sm text-muted">{{ $t('editor.diagram_dialog.code_label') }}</span>
        <UTextarea
          v-model="code"
          :rows="8"
          autoresize
          class="font-mono"
          :placeholder="$t('editor.diagram_dialog.code_placeholder')"
        />
      </label>

      <section class="rounded-xl border border-default p-4 overflow-x-auto">
        <h3 class="text-sm text-muted mb-2">{{ $t('editor.diagram_dialog.preview') }}</h3>
        <div ref="previewEl" class="mermaid-block" />
        <p v-if="error" class="text-sm text-error" role="alert">
          {{ $t('editor.diagram_dialog.invalid') }}
        </p>
      </section>
    </div>
  </UiDialog>
</template>
