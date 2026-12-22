import { defineStore } from 'pinia'
import { toRaw } from 'vue'
import type {
  Document,
  DocumentSummary,
  ProjectedDocument,
  TaskStatus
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
import { limitDocumentContent } from '../utils/document-content'
import { useSpacesStore } from './spaces'

/** Fields a caller may set when creating a Document. */
export type DocumentInput = Partial<
  Pick<
    Document,
    | 'spaceId'
    | 'type'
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

/** Fields a caller may change after creation; the type is immutable. */
export type DocumentUpdate = Partial<
  Pick<
    Document,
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
 * The manual order of one column after a drop: every Document in it, in the
 * order it now appears. Used by the Board, where dragging both reorders and,
 * across columns, changes the status.
 */
export type DocumentOrder = {
  status: TaskStatus
  ids: string[]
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
   * Ids of the scoped Documents whose body matches `query`. Callers filter the
   * View/Space/labels first and pass only the remaining candidates.
   */
  async function searchBodies(
    query: string,
    scopeIds: readonly string[]
  ): Promise<Set<string>> {
    return searchDocumentBodies(db, query, scopeIds)
  }

  async function createDocument(
    input: DocumentInput = {}
  ): Promise<ProjectedDocument | null> {
    const spaceId = input.spaceId ?? spacesStore.currentSpace?.id
    if (isReadOnly(spaceId)) return null

    const now = Date.now()
    const type = input.type ?? 'document'
    const taskMetadata =
      type === 'task'
        ? {
            status: input.status ?? 'idea',
            due: input.due ?? null,
            priority: input.priority ?? false,
            position: input.position ?? null
          }
        : { status: null, due: null, priority: false, position: null }
    const document: Document = {
      id: crypto.randomUUID(),
      spaceId: spaceId as string,
      type,
      title: input.title ?? '',
      body: limitDocumentContent(type, input.body ?? ''),
      ...taskMetadata,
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
    changes: DocumentUpdate
  ): Promise<ProjectedDocument | null> {
    const current = await getById(id)
    if (!current || isReadOnly(current.spaceId)) return null

    const next: ProjectedDocument = toStorable({
      ...current,
      ...changes,
      body:
        changes.body === undefined
          ? current.body
          : limitDocumentContent(current.type, changes.body),
      id: current.id,
      type: current.type,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
      deletedAt: current.deletedAt,
      syncedAt: current.syncedAt
    })
    if (next.type !== 'task') {
      next.status = null
      next.due = null
      next.priority = false
      next.position = null
    } else if (next.status === null) {
      next.status = current.status ?? 'idea'
    }
    if (changes.body === undefined) {
      await putDocumentSummary(db, next)
    } else {
      await putDocument(db, next)
    }
    return next
  }

  /**
   * Applies one or more column orders in a single write. Only rows whose
   * position or status actually changed are touched, so a reorder does not
   * stamp `updatedAt` on the whole column (and queue every row for sync).
   *
   * `status` travels with the order because dragging a card to another column
   * is the same gesture as reordering it.
   */
  async function reorderDocuments(orders: DocumentOrder[]): Promise<void> {
    const assignments = new Map<
      string,
      { position: number; status: TaskStatus }
    >()
    for (const { status, ids } of orders) {
      ids.forEach((id, position) => assignments.set(id, { position, status }))
    }
    if (assignments.size === 0) return

    const rows = await db.documents.bulkGet([...assignments.keys()])
    const now = Date.now()
    const changes = rows.flatMap((row) => {
      const assignment = row ? assignments.get(row.id) : undefined
      if (
        !row ||
        !assignment ||
        row.type !== 'task' ||
        isReadOnly(row.spaceId)
      ) {
        return []
      }
      if (
        row.position === assignment.position &&
        row.status === assignment.status
      ) {
        return []
      }
      return [{ key: row.id, changes: { ...assignment, updatedAt: now } }]
    })
    if (changes.length === 0) return
    await db.documents.bulkUpdate(changes)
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
    reorderDocuments,
    removeDocument,
    restoreDocument,
    toggleFavourite,
    setFavouriteMany,
    removeDocuments,
    restoreDocuments,
    addLabels
  }
})
