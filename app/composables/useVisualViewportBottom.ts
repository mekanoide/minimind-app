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
      bottom.value = Math.max(
        0,
        window.innerHeight - current.height - current.offsetTop
      )
    }

    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    // With `interactive-widget=resizes-content` the keyboard shrinks the layout
    // viewport too, and the visual viewport can report the smaller height
    // before `innerHeight` catches up. Re-reading on the window resize clears
    // that transient offset instead of leaving the surface floating mid-screen.
    window.addEventListener('resize', update)
    update()

    stop = () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  })

  onBeforeUnmount(() => {
    stop?.()
    stop = null
  })

  return bottom
}
