import { db } from '../services/db'
import { dbLiveQuery } from '../services/dbLiveQuery'
import type { DbLiveQuerySubscription } from '../services/dbLiveQuery'
import type { ProjectedDocument } from '../services/document-projection'
import { useContextsStore } from '../stores/contexts'

/**
 * Live feed of the Active Space's Documents, newest first. Reads the local
 * projection (ticket 08 phase 0) so the dashboard does not need the v5 stores.
 */
export function useDocumentFeed() {
  const contextsStore = useContextsStore()
  const documents = ref<ProjectedDocument[]>([])
  let subscription: DbLiveQuerySubscription | null = null
  let generation = 0

  function subscribe(spaceId: string): void {
    subscription?.unsubscribe()
    const current = ++generation

    subscription = dbLiveQuery(async () => {
      const rows = await db.documents.where('spaceId').equals(spaceId).toArray()
      return (rows as ProjectedDocument[])
        .filter((document) => document.deletedAt === null)
        .sort((a, b) => b.createdAt - a.createdAt)
    }).subscribe((rows) => {
      if (current === generation) documents.value = rows
    })
  }

  watch(
    () => contextsStore.currentContext?.id,
    (spaceId) => {
      if (!spaceId) {
        subscription?.unsubscribe()
        subscription = null
        documents.value = []
        return
      }
      subscribe(spaceId)
    },
    { immediate: true }
  )

  onUnmounted(() => subscription?.unsubscribe())

  return { documents }
}
