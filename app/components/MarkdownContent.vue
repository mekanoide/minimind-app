<script setup lang="ts">
import { renderMarkdownToHtml } from '../utils/markdown-content'
import { renderMermaid } from '../utils/mermaid'

/**
 * Read-only Markdown body. Formulas come out of the parser already rendered by
 * KaTeX; Mermaid diagrams need the browser, so they arrive as empty containers
 * carrying their source and are hydrated here.
 */
const props = defineProps<{ content: string }>()

const html = computed(() => renderMarkdownToHtml(props.content ?? ''))
const container = useTemplateRef<HTMLElement>('container')

/**
 * Bumped per hydration run: after a theme change or a content swap, a render
 * still in flight must not paint over the newer one.
 */
let generation = 0
let observer: MutationObserver | null = null

async function hydrateMermaid(): Promise<void> {
  const root = container.value
  if (!root) return
  const current = ++generation
  const blocks = Array.from(root.querySelectorAll<HTMLElement>('.mermaid-block[data-code]'))

  await Promise.all(
    blocks.map(async block => {
      const code = block.dataset.code ?? ''
      block.textContent = '…'
      block.removeAttribute('data-error')
      try {
        const svg = await renderMermaid(code)
        if (current !== generation) return
        block.innerHTML = svg
      } catch {
        if (current !== generation) return
        block.textContent = code
        block.dataset.error = 'true'
      }
    })
  )
}

onMounted(() => {
  void hydrateMermaid()
  // Mermaid bakes the palette into the SVG: a theme switch needs a re-render.
  observer = new MutationObserver(() => void nextTick(hydrateMermaid))
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})

watch(
  () => props.content,
  () => void nextTick(hydrateMermaid)
)

onBeforeUnmount(() => {
  generation += 1
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div ref="container" v-html="html" />
</template>
