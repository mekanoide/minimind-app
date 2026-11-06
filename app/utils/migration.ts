import type {
  Context,
  JournalEntry,
  Label as V5Label,
  List,
  Note,
  Task
} from '../../types/content'
import type { Document, Label, Space } from '../../types/v6'
import { notePreview } from './notes'

/**
 * Migration transform: v5 entity types → v6 domain model (ADR-0001, ADR-0002,
 * ADR-0003). Pure functions — no I/O, no keys — so the local Dexie upgrade and
 * the synced migration reuse them verbatim.
 */

const MARKDOWN_SPECIAL = /([\\`*_[\]()<>|~!{}])/g

/**
 * Escapes Markdown punctuation so a list item title or description re-reads
 * literally instead of becoming emphasis, a link or a nested list.
 */
export function escapeMarkdown(value: string): string {
  return value.replace(MARKDOWN_SPECIAL, '\\$1')
}

function baseDocument(
  id: string,
  spaceId: string,
  {
    createdAt,
    updatedAt,
    deletedAt,
    syncedAt
  }: Pick<Document, 'createdAt' | 'updatedAt' | 'deletedAt' | 'syncedAt'>
): Document {
  return {
    id,
    spaceId,
    title: '',
    body: '',
    status: null,
    due: null,
    priority: null,
    position: null,
    favourite: false,
    labels: [],
    createdAt,
    updatedAt,
    deletedAt,
    syncedAt
  }
}

/**
 * Picks the Space that becomes the Default Space after the upgrade: the first
 * active context by v5 position, then by creation time. Returns `null` when
 * every context is soft-deleted.
 */
export function pickDefaultContext(contexts: Context[]): Context | null {
  return (
    [...contexts]
      .filter((context) => context.deletedAt === null)
      .sort(
        (a, b) => a.position - b.position || a.createdAt - b.createdAt
      )[0] ?? null
  )
}

export function contextToSpace(
  context: Context,
  isDefault = false
): Space {
  return {
    id: context.id,
    name: context.name,
    color: context.color,
    isDefault,
    position: context.position,
    createdAt: context.createdAt,
    updatedAt: context.updatedAt,
    deletedAt: context.deletedAt,
    syncedAt: context.syncedAt
  }
}

/** v5 Label → v6 Label: only the foreign key name changes (contextId → spaceId). */
export function labelToLabel(label: V5Label): Label {
  return {
    id: label.id,
    spaceId: label.contextId,
    name: label.name,
    createdAt: label.createdAt,
    updatedAt: label.updatedAt,
    deletedAt: label.deletedAt,
    syncedAt: label.syncedAt
  }
}

export function noteToDocument(note: Note): Document {
  return {
    ...baseDocument(note.id, note.contextId, note),
    title: note.title,
    body: note.content,
    favourite: note.favourite,
    labels: note.labels ?? []
  }
}

/** Inverse of `noteToDocument`, for content pulled from a shared Space. */
export function documentToNote(document: Document): Note {
  return {
    id: document.id,
    contextId: document.spaceId,
    title: document.title,
    content: document.body,
    preview: notePreview(document.body),
    favourite: document.favourite,
    labels: document.labels,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    deletedAt: document.deletedAt,
    syncedAt: document.syncedAt
  }
}

export function taskToDocument(task: Task): Document {
  return {
    ...baseDocument(task.id, task.contextId, task),
    title: task.title,
    body: task.description,
    status: task.completed ? 'done' : 'todo',
    due: task.dueDate ?? null,
    priority: task.priority,
    position: task.position,
    labels: task.labels ?? []
  }
}

/**
 * Serialises v5 list items as a Markdown checklist. Titles and descriptions are
 * escaped so brackets, asterisks and similar characters stay literal.
 */
export function listItemsToMarkdown(items: List['items']): string {
  return [...items]
    .sort((a, b) => a.position - b.position)
    .map((item) => {
      const checkbox = item.checked ? '[x]' : '[ ]'
      const lines = [`- ${checkbox} ${escapeMarkdown(item.title)}`]

      if (item.description) {
        lines.push(`  - ${escapeMarkdown(item.description)}`)
      }
      if (item.url) {
        lines.push(`  - ${escapeMarkdown(item.url)}`)
      }

      return lines.join('\n')
    })
    .join('\n')
}

export function listToDocument(list: List): Document {
  return {
    ...baseDocument(list.id, list.contextId, list),
    title: list.title,
    body: listItemsToMarkdown(list.items),
    favourite: list.favourite,
    labels: list.labels ?? []
  }
}

export function entryToDocument(entry: JournalEntry): Document {
  return {
    ...baseDocument(entry.id, entry.contextId, entry),
    body: entry.content
  }
}
