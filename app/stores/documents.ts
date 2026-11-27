import { defineStore } from 'pinia'
import { toRaw } from 'vue'
import type {
  Document,
  DocumentSummary,
  ProjectedDocument
} from '../../types/v6'
import {
  getDocument,
  listDocumentSummaries,
  putDocument,
  putDocumentSummary,
  searchDocumentBodies
} from '../services/document-records'
import { db } from '../services/db'
import { dbLiveQuery } from '../services/dbLiveQuery'
import type { DbLiveQuerySubscription } from '../services/dbLiveQuery'
import { useSpacesStore } from './spaces'

/** Fields a caller may set when creating or editing a Document. */
export type DocumentInput = Partial<
  Pick<
    Document,
    | 'spaceId'
    | 'title'
    | 'body'
    | 'status'
    | 'due'
    | 'priority'
    | 'position'
    | 'favourite'
    | 'labels'
  >
>

/**
 * IndexedDB stores values with the structured clone algorithm, which rejects
 * Vue's reactive proxies. The editor binds a reactive Document, so a write must
 * receive plain data: `labels` is the only nested value a Document holds.
 */
function toStorable(document: ProjectedDocument): ProjectedDocument {
  const raw = toRaw(document)
  return { ...raw, labels: [...(raw.labels ?? [])] }
}

/**
 * The single store for Documents.
 *
 * The list surface holds summaries only, so the dashboard never loads the
 * Markdown of every Document. `getById` assembles the full Document on demand.
 *
 * Writes go to the `documents` and `document_bodies` tables only. The v5 tables
 * are a frozen rollback copy: the projection used to mirror v5 rows into
 * Documents, and that direction is gone so neither side can silently overwrite
 * the other.
 */
export const useDocumentsStore = defineStore('documents', () => {
  const spacesStore = useSpacesStore()

  /** Summaries of the Active Space's Documents, newest first. */
  const documents = ref<DocumentSummary[]>([])
  let subscription: DbLiveQuerySubscription | null = null
  let generation = 0

  function subscribe(spaceId: string): void {
    subscription?.unsubscribe()
    const current = ++generation

    subscription = dbLiveQuery(async () => {
      const rows = await listDocumentSummaries(db, spaceId)
      return rows
        .filter((document) => document.deletedAt === null)
        .sort((a, b) => b.createdAt - a.createdAt)
    }).subscribe((rows) => {
      if (current === generation) documents.value = rows
    })
  }

  watch(
    () => spacesStore.currentSpace?.id,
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

  function isReadOnly(spaceId: string | undefined): boolean {
    return spaceId === undefined || spacesStore.spaceKind(spaceId) === 'read_only'
  }

  async function getById(id: string): Promise<ProjectedDocument | null> {
    return getDocument(db, id)
  }

  /**
   * Ids of Documents whose body matches `query`. Streams the body rows instead
   * of materialising them, and only runs while the search bar has text.
   */
  async function searchBodies(query: string): Promise<Set<string>> {
    return searchDocumentBodies(db, query)
  }

  async function createDocument(
    input: DocumentInput = {}
  ): Promise<ProjectedDocument | null> {
    const spaceId = input.spaceId ?? spacesStore.currentSpace?.id
    if (isReadOnly(spaceId)) return null

    const now = Date.now()
    const document: Document = {
      id: crypto.randomUUID(),
      spaceId: spaceId as string,
      title: input.title ?? '',
      body: input.body ?? '',
      status: input.status ?? null,
      due: input.due ?? null,
      priority: input.priority ?? null,
      position: input.position ?? null,
      favourite: input.favourite ?? false,
      labels: [...(input.labels ?? [])],
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncedAt: null
    }
    await putDocument(db, document)
    return document
  }

  /**
   * Merges the changes into the stored Document. `id`, `createdAt` and the
   * soft-delete fields are not caller-writable.
   *
   * A change without `body` only rewrites the summary: toggling a favourite or
   * adding a label must not re-copy a long Markdown body.
   */
  async function updateDocument(
    id: string,
    changes: DocumentInput
  ): Promise<ProjectedDocument | null> {
    const current = await getById(id)
    if (!current || isReadOnly(current.spaceId)) return null

    const next: ProjectedDocument = toStorable({
      ...current,
      ...changes,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
      deletedAt: current.deletedAt,
      syncedAt: current.syncedAt
    })
    if (changes.body === undefined) {
      await putDocumentSummary(db, next)
    } else {
      await putDocument(db, next)
    }
    return next
  }

  /** Soft delete: the row stays as the local undo/rollback copy. */
  async function removeDocument(id: string): Promise<boolean> {
    const current = await getById(id)
    if (!current || isReadOnly(current.spaceId)) return false

    const now = Date.now()
    await putDocumentSummary(db, {
      ...current,
      deletedAt: now,
      updatedAt: now
    })
    return true
  }

  async function restoreDocument(id: string): Promise<boolean> {
    const current = await getById(id)
    if (!current || isReadOnly(current.spaceId)) return false

    await putDocumentSummary(db, {
      ...current,
      deletedAt: null,
      updatedAt: Date.now()
    })
    return true
  }

  async function toggleFavourite(id: string): Promise<boolean> {
    const current = await getById(id)
    if (!current) return false
    return (
      (await updateDocument(id, {
        favourite: !current.favourite
      })) !== null
    )
  }

  /** Sets the same favourite value on a selection (bulk bar). */
  async function setFavouriteMany(
    ids: string[],
    favourite: boolean
  ): Promise<void> {
    for (const id of ids) {
      await updateDocument(id, { favourite })
    }
  }

  /** Soft-deletes a selection; returns the ids it could delete. */
  async function removeDocuments(ids: string[]): Promise<string[]> {
    const removed: string[] = []
    for (const id of ids) {
      if (await removeDocument(id)) removed.push(id)
    }
    return removed
  }

  async function restoreDocuments(ids: string[]): Promise<void> {
    for (const id of ids) {
      await restoreDocument(id)
    }
  }

  /** Merges labels into each Document, without dropping their existing ones. */
  async function addLabels(ids: string[], labelIds: string[]): Promise<void> {
    for (const id of ids) {
      const current = await getById(id)
      if (!current) continue
      const labels = [...new Set([...current.labels, ...labelIds])]
      await updateDocument(id, { labels })
    }
  }

  return {
    documents,
    getById,
    searchBodies,
    createDocument,
    updateDocument,
    removeDocument,
    restoreDocument,
    toggleFavourite,
    setFavouriteMany,
    removeDocuments,
    restoreDocuments,
    addLabels
  }
})
