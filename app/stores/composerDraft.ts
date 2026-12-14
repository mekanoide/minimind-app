import { defineStore } from 'pinia'
import type { Priority } from '../../types/content'
import type { DocumentStatus } from '../../types/v6'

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
  const status = ref<DocumentStatus>(null)
  const priority = ref<Priority>(null)
  const due = ref<number | null>(null)
  /**
   * Note the draft has already created. The composer writes as the user types,
   * so the id has to sit here: the page persists from an async handler that
   * runs after the draft was cleared.
   */
  const noteId = ref<string | null>(null)

  /** Binds the slot to a page; another page starts from an empty draft. */
  function begin(nextKey: string): void {
    if (key.value === nextKey) return
    key.value = nextKey
    clear()
    noteId.value = null
  }

  /**
   * Drops the text. The note it already created is kept on purpose: closing a
   * draft finishes it unless the page decides the note is empty and removes it,
   * which is why `noteId` survives until the page clears it.
   */
  function clear(): void {
    title.value = ''
    content.value = ''
    labels.value = []
    status.value = null
    priority.value = null
    due.value = null
  }

  function setNoteId(next: string | null): void {
    noteId.value = next
  }

  return {
    title,
    content,
    labels,
    status,
    priority,
    due,
    noteId,
    begin,
    clear,
    setNoteId
  }
})
