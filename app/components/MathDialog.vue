<script setup lang="ts">
import { mathKindFromSource, renderMathHtml } from '../utils/math'

const props = defineProps<{
  /** The node's kind while editing; `null` while inserting. A line break overrides it. */
  kind: 'inline' | 'block' | null
  initialLatex: string
}>()

const open = defineModel<boolean>()

const emit = defineEmits<{
  update: [latex: string, kind: 'inline' | 'block']
}>()

const latex = ref(props.initialLatex)

watch(open, (value) => {
  if (value) latex.value = props.initialLatex
})

/**
 * A line break always makes the formula a block. Without one, an edited
 * formula keeps its node's kind — a single-line block is still a block — while
 * a new formula starts inline.
 */
const detectedKind = computed(() =>
  mathKindFromSource(latex.value) === 'block' ? 'block' : (props.kind ?? 'inline')
)

/**
 * Inline formulas stay on one line: the tokenizer does not accept a line break
 * inside `$...$`, so a saved one would reopen as plain text. A block keeps its
 * line breaks.
 */
const normalizedLatex = computed(() => {
  const trimmed = latex.value.trim()
  return detectedKind.value === 'inline' ? trimmed.replace(/\s*\n+\s*/g, ' ') : trimmed
})

const preview = computed(() =>
  normalizedLatex.value ? renderMathHtml(normalizedLatex.value, detectedKind.value === 'block') : ''
)

/* No confirm step: the document holds the formula as it is typed, like every
   other edit in the editor. Closing the dialog just stops editing it. */
watch(normalizedLatex, (value) => {
  if (open.value) emit('update', value, detectedKind.value)
})
</script>

<template>
  <ResponsiveDialog v-model="open" :title="$t('editor.math_dialog.title')" dismissible>
    <div class="space-y-4">
      <UFormField :label="$t('editor.math_dialog.latex_label')">
        <UTextarea
          v-model="latex"
          :rows="2"
          autofocus
          autoresize
          class="font-mono w-full"
          :placeholder="$t('editor.math_dialog.latex_placeholder')"
        />
      </UFormField>
      <section class="space-y-4 p-4 border border-default/40 rounded-xl">
        <h3 class="sr-only">{{ $t('editor.math_dialog.preview') }}</h3>
        <!-- KaTeX output with `trust: false`: generated from the source, never
             raw user HTML. Empty source: nothing to preview yet. -->
        <div v-if="preview" v-html="preview" />
      </section>
    </div>
  </ResponsiveDialog>
</template>
