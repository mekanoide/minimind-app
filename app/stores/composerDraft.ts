import { defineStore } from 'pinia'

/**
 * Draft of the dashboard composer.
 *
 * It lives app-wide on purpose: the mobile and desktop layouts mount different
 * headers (`v-if` branches in `default.vue`), so crossing the breakpoint
 * destroys and recreates the composer. The text has to outlive that. `begin`
 * ties the single slot to the page that is capturing, so a draft never lands in
 * another entity's composer.
 */
export const useComposerDraftStore = defineStore('composerDraft', () => {
  const key = ref('')
  const title = ref('')
  const content = ref('')
  const labels = ref<string[]>([])

  /** Binds the slot to a page; another page starts from an empty draft. */
  function begin(nextKey: string): void {
    if (key.value === nextKey) return
    key.value = nextKey
    clear()
  }

  /** Drops the draft: after it was stored, or when the user cancels it. */
  function clear(): void {
    title.value = ''
    content.value = ''
    labels.value = []
  }

  return { title, content, labels, begin, clear }
})
