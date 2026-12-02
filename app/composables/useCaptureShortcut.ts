import { onKeyStroke } from '@vueuse/core'
import type { Ref } from 'vue'

type Focusable = { focus: () => void } | null | undefined

function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  return (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.tagName === 'SELECT' ||
    element.isContentEditable
  )
}

function isDialogOpen(): boolean {
  return document.querySelector('[role="dialog"]') !== null
}

/**
 * Focuses the capture bar from anywhere in a View.
 *
 * `Cmd/Ctrl+N` is reserved by the browser (it opens a new window and cannot be
 * intercepted), so the shortcut is a bare `n`. It stands down while the user is
 * typing or a dialog is open, where the letter must keep its literal meaning.
 */
export function useCaptureShortcut(target: Ref<Focusable>): void {
  onKeyStroke('n', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (isEditableTarget(event.target) || isDialogOpen()) return
    event.preventDefault()
    target.value?.focus()
  })
}
