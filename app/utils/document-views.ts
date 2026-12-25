import type { DocumentSummary, DocumentType } from '../../types/v6'
import type { DocumentSort } from '../../types/views'

/** Route of the built-in View that owns each Document type. */
export const DOCUMENT_TYPE_ROUTES: Record<DocumentType, string> = {
  document: '/documents',
  journal: '/journal',
  task: '/tasks'
}

/** Keeps the Documents that belong to one View's collection. */
export function filterDocumentsByType(
  documents: DocumentSummary[],
  type: DocumentType
): DocumentSummary[] {
  return documents.filter((document) => document.type === type)
}

/** Documents opens on the same order the store subscribes to: newest first. */
export const DEFAULT_DOCUMENT_SORT: DocumentSort = {
  by: 'creation',
  order: 'desc'
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base' })
}

/**
 * Orders two Documents for the Documents View. Ties fall back to the newest
 * Document and then to the id, so the grid never reshuffles between renders.
 */
export function compareDocuments(
  a: DocumentSummary,
  b: DocumentSummary,
  sort: DocumentSort
): number {
  const direction = sort.order === 'asc' ? 1 : -1

  let result = 0
  switch (sort.by) {
    case 'title':
      result = compareText(a.title, b.title)
      break
    case 'updated':
      result = a.updatedAt - b.updatedAt
      break
    case 'creation':
      result = a.createdAt - b.createdAt
      break
  }

  if (result !== 0) return result * direction
  return b.createdAt - a.createdAt || a.id.localeCompare(b.id)
}

export function sortDocuments(
  documents: DocumentSummary[],
  sort: DocumentSort
): DocumentSummary[] {
  return [...documents].sort((a, b) => compareDocuments(a, b, sort))
}

/** Local midnight for a `{ year, month, day }` calendar value. */
export function calendarDayToTimestamp(date: {
  year: number
  month: number
  day: number
}): number {
  return new Date(date.year, date.month - 1, date.day).getTime()
}

/** Keeps the Documents created on any of the given local days. */
export function filterDocumentsByDays(
  documents: DocumentSummary[],
  days: ReadonlySet<number>
): DocumentSummary[] {
  return documents.filter((document) =>
    days.has(startOfLocalDay(document.createdAt))
  )
}

/**
 * Keeps the Documents that carry at least one of the selected labels. An empty
 * selection is not a filter, so every Document survives it.
 */
export function filterDocumentsByLabels(
  documents: DocumentSummary[],
  labelIds: string[]
): DocumentSummary[] {
  if (labelIds.length === 0) return documents
  return documents.filter((document) =>
    document.labels.some((id) => labelIds.includes(id))
  )
}

/**
 * Order inside a Board column: the manual position when present, newest first
 * otherwise. A status change on its own keeps positions, so the card lands
 * where its old order left it; dragging is what rewrites them.
 */
export function sortBoardColumn(
  documents: DocumentSummary[]
): DocumentSummary[] {
  return [...documents].sort((a, b) => {
    const positionA = a.position ?? Number.MAX_SAFE_INTEGER
    const positionB = b.position ?? Number.MAX_SAFE_INTEGER
    if (positionA !== positionB) return positionA - positionB
    return b.createdAt - a.createdAt
  })
}

/**
 * Position that lands a new Task above every positioned sibling in its column.
 * Only the new row is written: the rest of the column keeps its positions and
 * is never stamped as updated just to make room at the top.
 */
export function nextBoardTopPosition(
  positions: readonly (number | null)[]
): number {
  let min = Number.POSITIVE_INFINITY
  for (const position of positions) {
    if (position !== null && position < min) min = position
  }
  return Number.isFinite(min) ? min - 1 : 0
}

/** `YYYY-MM-DD` for a native date input, in the user's local day. */
export function toDateInputValue(timestamp: number | null): string {
  if (timestamp === null) return ''
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Local midnight of a `YYYY-MM-DD` value, or null when it is empty. */
export function fromDateInputValue(value: string): number | null {
  if (!value) return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day).getTime()
}

export type DocumentDayGroup = {
  /** Local midnight of the group, in epoch milliseconds. */
  day: number
  documents: DocumentSummary[]
}

/** Local midnight for a timestamp, so a feed groups by the user's day. */
export function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/**
 * Groups the feed by creation day, preserving the incoming order. The story
 * runs newest first, so the groups come out newest first too.
 */
export function groupDocumentsByDay(
  documents: DocumentSummary[]
): DocumentDayGroup[] {
  const groups: DocumentDayGroup[] = []

  for (const document of documents) {
    const day = startOfLocalDay(document.createdAt)
    const last = groups[groups.length - 1]
    if (last?.day === day) {
      last.documents.push(document)
    } else {
      groups.push({ day, documents: [document] })
    }
  }

  return groups
}
