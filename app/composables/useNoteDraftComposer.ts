import { useNotesStore } from '../stores/notes'
import { useDraftComposer } from './useDraftComposer'

/**
 * Capture into the v5 notes table. Kept for the legacy `/notes` page; the
 * dashboard writes Documents instead.
 */
export function useNoteDraftComposer() {
  const notesStore = useNotesStore()
  return useDraftComposer({
    create: (input) =>
      notesStore.createNote({
        title: input.title,
        content: input.body,
        labels: input.labels
      }),
    update: (input) =>
      notesStore.updateNote({
        id: input.id,
        title: input.title,
        content: input.body,
        labels: input.labels
      }),
    remove: (id) => notesStore.removeNote(id),
    path: (id) => `/notes/${id}`
  })
}
