import type { Priority } from '../../types/content'
import type { DocumentStatus } from '../../types/v6'
import { useComposerDraftStore } from '../stores/composerDraft'

export type ComposerPayload = {
  /** Empty when the user did not name the capture; the title is optional. */
  title: string
  content: string
  labels: string[]
  status: DocumentStatus
  priority: Priority
  due: number | null
}

/**
 * The store-specific half of the draft lifecycle: where a captured draft is
 * created, updated and dropped. The dashboard writes Documents; the legacy
 * pages still write their v5 table.
 */
export type DraftTarget = {
  create(input: {
    title: string
    body: string
    labels: string[]
    status: DocumentStatus
    priority: Priority
    due: number | null
  }): Promise<{ id: string } | null>
  update(input: {
    id: string
    title: string
    body: string
    labels: string[]
    status: DocumentStatus
    priority: Priority
    due: number | null
  }): Promise<unknown>
  remove(id: string): Promise<unknown>
  /** Detail page that opens the captured entry. */
  path(id: string): string
}

/**
 * Shared capture lifecycle for the composer. The page owns the draft slot, but
 * the store writes as the user types and again when the composer closes, so
 * both writes must reach the same entry. This engine keeps that order and the
 * empty-draft rules; the caller only decides which store receives the write.
 */
export function useDraftComposer(target: DraftTarget) {
  const draftStore = useComposerDraftStore()
  const { t } = useI18n()
  const toast = useToast()

  function reportFailure(): void {
    toast.add({
      title: t('sharing.error'),
      icon: 'i-iconoven-alert-triangle'
    })
  }

  /** Persists a draft and reports the failure itself (read-only Space). */
  async function createFromDraft(payload: ComposerPayload) {
    const entry = await target.create({
      title: payload.title,
      body: payload.content,
      labels: payload.labels,
      status: payload.status,
      priority: payload.priority,
      due: payload.due
    })
    if (!entry) reportFailure()
    return entry
  }

  /**
   * The composer writes while the user types and emits again when it closes, so
   * both reach the same entry. A promise chain keeps the order: a close has to
   * see the entry its own debounced save created instead of racing it into an
   * orphan.
   */
  let queue: Promise<void> = Promise.resolve()

  function hasContent(payload: ComposerPayload): boolean {
    return payload.title.length > 0 || payload.content.trim().length > 0
  }

  /** Creates the entry on the first write and updates it from then on. */
  async function persist(payload: ComposerPayload): Promise<void> {
    if (!hasContent(payload)) return

    /* The title is optional: a capture without one stays untitled instead of
       acquiring a placeholder the user never wrote. */
    const entryId = draftStore.noteId
    if (entryId) {
      await target.update({
        id: entryId,
        title: payload.title,
        body: payload.content,
        labels: payload.labels,
        status: payload.status,
        priority: payload.priority,
        due: payload.due
      })
      return
    }

    const entry = await createFromDraft(payload)
    if (entry) draftStore.setNoteId(entry.id)
  }

  /** Closing an emptied draft drops the entry it had already created. */
  async function discard(): Promise<void> {
    const entryId = draftStore.noteId
    if (entryId) await target.remove(entryId)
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

  /** Full-screen button: the entry is saved and opened in its own page. */
  function handleExpand(payload: ComposerPayload): void {
    queue = queue.then(async () => {
      await persist(payload)
      const entryId = draftStore.noteId
      draftStore.setNoteId(null)
      if (entryId) await navigateTo(target.path(entryId))
    })
  }

  return { handleSave, handleClose, handleExpand }
}
