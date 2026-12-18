import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { Ref } from 'vue'

/**
 * Tracks how many pixels the on-screen keyboard covers at the bottom of the
 * viewport, so fixed bottom surfaces (drawers, editor bubbles) stay above it.
 */
export function useVisualViewportBottom(): Ref<number> {
  const bottom = ref(0)
  let stop: (() => void) | null = null

  onMounted(() => {
    const viewport = window.visualViewport
    if (!viewport) return

    const update = (): void => {
      const current = window.visualViewport
      if (!current) return
      bottom.value = window.innerHeight - current.height - current.offsetTop
    }

    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    update()

    stop = () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  })

  onBeforeUnmount(() => {
    stop?.()
    stop = null
  })

  return bottom
}
