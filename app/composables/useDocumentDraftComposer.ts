import { useDocumentsStore } from '../stores/documents'
import { useDraftComposer } from './useDraftComposer'

/** Capture into Documents: the dashboard's write path. */
export function useDocumentDraftComposer() {
  const documentsStore = useDocumentsStore()
  return useDraftComposer({
    create: (input) => documentsStore.createDocument(input),
    update: (input) =>
      documentsStore.updateDocument(input.id, {
        title: input.title,
        body: input.body,
        labels: input.labels,
        status: input.status,
        priority: input.priority,
        due: input.due
      }),
    remove: (id) => documentsStore.removeDocument(id),
    path: (id) => `/d/${id}`
  })
}
