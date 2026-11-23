<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import { renderMermaid } from '../utils/mermaid'

const props = defineProps<{ initialCode: string }>()

const open = defineModel<boolean>()

const emit = defineEmits<{
  save: [code: string]
}>()

const code = ref(props.initialCode)
const error = ref(false)
const previewEl = useTemplateRef<HTMLElement>('previewEl')

/** Discards renders that resolve after the code changed again. */
let generation = 0

watch(open, (value) => {
  if (!value) return
  code.value = props.initialCode
  error.value = false
  nextTick(() => void renderPreview())
})

watchDebounced(code, () => void renderPreview(), { debounce: 250 })

async function renderPreview(): Promise<void> {
  const current = ++generation
  const el = previewEl.value
  if (!open.value || !code.value.trim() || !el) {
    el?.replaceChildren()
    error.value = false
    return
  }
  error.value = false
  try {
    const svg = await renderMermaid(code.value.trim())
    if (current !== generation || !previewEl.value) return
    previewEl.value.innerHTML = svg
  } catch {
    if (current !== generation || !previewEl.value) return
    const pre = document.createElement('pre')
    pre.className = 'mermaid-block__error'
    pre.textContent = code.value
    previewEl.value.replaceChildren(pre)
    error.value = true
  }
}

function submit(): void {
  const trimmed = code.value.trim()
  if (!trimmed) return
  emit('save', trimmed)
  open.value = false
}
</script>

<template>
  <ResponsiveDialog v-model="open" :title="$t('editor.diagram_dialog.title')">
    <form class="grid gap-3" @submit.prevent="submit">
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
        <p v-if="error" class="text-sm text-error">{{ $t('editor.diagram_dialog.invalid') }}</p>
      </section>

      <UButton type="submit" block size="xl" :label="$t('save')" :disabled="!code.trim()" />
    </form>
  </ResponsiveDialog>
</template>
