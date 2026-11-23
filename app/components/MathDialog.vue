<script setup lang="ts">
import { renderMathHtml } from '../utils/math'

const props = defineProps<{
  kind: 'inline' | 'block'
  initialLatex: string
}>()

const open = defineModel<boolean>()

const emit = defineEmits<{
  update: [latex: string]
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

/* No confirm step: the document holds the formula as it is typed, like every
   other edit in the editor. Closing the dialog just stops editing it. */
watch(normalizedLatex, (value) => {
  if (open.value) emit('update', value)
})
</script>

<template>
  <ResponsiveDialog v-model="open" :title="$t(title)">
    <div class="space-y-4">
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
             raw user HTML. Empty source: nothing to preview yet. -->
        <div v-if="preview" v-html="preview" class="text-xl" />
      </section>
    </div>
  </ResponsiveDialog>
</template>
