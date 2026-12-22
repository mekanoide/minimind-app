import type { DocumentType } from '../../types/v6'
import { limitDocumentContent } from '../utils/document-content'
import { useDocumentsStore } from '../stores/documents'
import { useDraftComposer } from './useDraftComposer'

/** Capture into one Document collection: each View writes its own type. */
export function useDocumentDraftComposer(type: DocumentType) {
  const documentsStore = useDocumentsStore()
  const bodyForType = (body: string) => limitDocumentContent(type, body)
  return useDraftComposer({
    create: (input) =>
      documentsStore.createDocument({
        ...input,
        type,
        body: bodyForType(input.body)
      }),
    update: (input) =>
      documentsStore.updateDocument(input.id, {
        title: input.title,
        body: bodyForType(input.body),
        labels: input.labels
      }),
    remove: (id) => documentsStore.removeDocument(id),
    path: (id) => `/d/${id}`
  })
}
