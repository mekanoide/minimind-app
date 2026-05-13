import { onLongPress } from '@vueuse/core'

export function useCardLongPress(emit: {
  (e: 'long-press', event: PointerEvent): void
  (e: 'click'): void
}) {
  const cardRef = ref<HTMLElement | null>(null)
  let justLongPressed = false

  function handleLongPress(event: PointerEvent) {
    event.preventDefault()
    justLongPressed = true
    emit('long-press', event)
  }

  function handleClick() {
    if (justLongPressed) {
      justLongPressed = false
      return
    }
    emit('click')
  }

  onLongPress(cardRef, handleLongPress, {
    modifiers: { prevent: true, stop: true }
  })

  return { cardRef, handleLongPress, handleClick }
}
