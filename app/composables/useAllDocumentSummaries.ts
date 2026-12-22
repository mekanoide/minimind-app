import { onScopeDispose, ref } from 'vue'
import type { DocumentSummary } from '../../types/v6'
import { db } from '../services/db'
import { dbLiveQuery } from '../services/dbLiveQuery'

/**
 * Live summaries of every active Space's Documents, for surfaces that read
 * across Spaces (Home). The Documents store stays scoped to the Active Space.
 */
export function useAllDocumentSummaries() {
  const documents = ref<DocumentSummary[]>([])

  const subscription = dbLiveQuery(async () =>
    (await db.documents.toArray()).filter(
      (document) => document.deletedAt === null
    )
  ).subscribe((rows) => {
    documents.value = rows
  })

  onScopeDispose(() => {
    subscription.unsubscribe()
  })

  return documents
}
