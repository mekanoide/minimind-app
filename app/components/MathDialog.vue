<script setup lang="ts">
import { renderMathHtml } from '../utils/math'

const props = defineProps<{
  kind: 'inline' | 'block'
  initialLatex: string
}>()

const open = defineModel<boolean>()

const emit = defineEmits<{
  save: [latex: string]
}>()

const latex = ref(props.initialLatex)

watch(open, (value) => {
  if (value) latex.value = props.initialLatex
})

const title = computed(() =>
  props.kind === 'inline' ? 'editor.math_dialog.title_inline' : 'editor.math_dialog.title_block'
)

/**
 * Inline formulas stay on one line: the tokenizer does not accept a line break
 * inside `$...$`, so a saved one would reopen as plain text.
 */
const normalizedLatex = computed(() =>
  props.kind === 'inline' ? latex.value.trim().replace(/\s*\n+\s*/g, ' ') : latex.value.trim()
)

const preview = computed(() =>
  normalizedLatex.value ? renderMathHtml(normalizedLatex.value, props.kind === 'block') : ''
)

function submit(): void {
  if (!normalizedLatex.value) return
  emit('save', normalizedLatex.value)
  open.value = false
}
</script>

<template>
  <ResponsiveDialog v-model="open" :title="$t(title)">
    <form class="space-y-4" @submit.prevent="submit">
      <UFormField :label="$t('editor.math_dialog.latex_label')">
        <UTextarea
          v-model="latex"
          :rows="2"
          autoresize
          class="font-mono w-full"
          :placeholder="$t('editor.math_dialog.latex_placeholder')"
        />
      </UFormField>
      <section class="space-y-4 p-4 border border-default/40 rounded-xl">
        <h3 class="sr-only">{{ $t('editor.math_dialog.preview') }}</h3>
        <!-- KaTeX output with `trust: false`: generated from the source, never
             raw user HTML. -->
        <div v-if="preview" v-html="preview" class="text-xl" />
        <p v-else class="text-muted">{{ $t('editor.math_dialog.invalid') }}</p>
      </section>
      <footer class="flex gap-2 mt-4">
        <UButton type="submit" size="lg" :label="$t('save')" :disabled="!normalizedLatex" />
        <UButton
          variant="outline"
          color="neutral"
          size="lg"
          :label="$t('close')"
          @click="open = false"
        />
      </footer>
    </form>
  </ResponsiveDialog>
</template>
