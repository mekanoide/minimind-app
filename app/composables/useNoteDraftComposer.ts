import { useNotesStore } from '../stores/notes'
import { useComposerDraftStore } from '../stores/composerDraft'

export type ComposerPayload = {
  /** Empty when the user did not name the capture; the title is optional. */
  title: string
  content: string
  labels: string[]
}

/**
 * Shared capture logic for the note composer. The notes page and the temporary
 * dashboard both create a note on the first write and update the same note
 * afterwards; keeping it here avoids two subtly different draft lifecycles.
 */
export function useNoteDraftComposer() {
  const notesStore = useNotesStore()
  const draftStore = useComposerDraftStore()
  const { t } = useI18n()
  const toast = useToast()

  /** Persists a draft and reports the failure itself (read-only Space). */
  async function createNoteFromDraft(payload: ComposerPayload) {
    const note = await notesStore.createNote({
      title: payload.title,
      content: payload.content,
      labels: payload.labels
    })
    if (!note) {
      toast.add({
        title: t('sharing.error'),
        icon: 'i-mingcute-alert-line'
      })
    }
    return note
  }

  /**
   * The composer writes while the user types and emits again when it closes, so
   * both reach the same note. A promise chain keeps the order: a close has to
   * see the note its own debounced save created instead of racing it into an
   * orphan.
   */
  let queue: Promise<void> = Promise.resolve()

  function hasContent(payload: ComposerPayload): boolean {
    return payload.title.length > 0 || payload.content.trim().length > 0
  }

  /** Creates the note on the first write and updates it from then on. */
  async function persist(payload: ComposerPayload): Promise<void> {
    if (!hasContent(payload)) return

    /* The title is optional: a capture without one stays untitled instead of
       acquiring a placeholder the user never wrote. */
    const noteId = draftStore.noteId
    if (noteId) {
      await notesStore.updateNote({
        id: noteId,
        title: payload.title,
        content: payload.content,
        labels: payload.labels
      })
      return
    }

    const note = await createNoteFromDraft(payload)
    if (note) draftStore.setNoteId(note.id)
  }

  /** Closing an emptied draft drops the note it had already created. */
  async function discard(): Promise<void> {
    const noteId = draftStore.noteId
    if (noteId) await notesStore.removeNote(noteId)
    draftStore.setNoteId(null)
  }

  function handleSave(payload: ComposerPayload): void {
    queue = queue.then(() => persist(payload))
  }

  function handleClose(payload: ComposerPayload): void {
    queue = queue.then(async () => {
      if (!hasContent(payload)) {
        await discard()
        return
      }

      await persist(payload)
      draftStore.setNoteId(null)
    })
  }

  /** Full-screen button: the note is saved and opened in its own page. */
  function handleExpand(payload: ComposerPayload): void {
    queue = queue.then(async () => {
      await persist(payload)
      const noteId = draftStore.noteId
      draftStore.setNoteId(null)
      if (noteId) await navigateTo(`/notes/${noteId}`)
    })
  }

  return { handleSave, handleClose, handleExpand }
}
