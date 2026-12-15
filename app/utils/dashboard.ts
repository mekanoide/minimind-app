import { addDays, endOfDay, startOfDay } from 'date-fns'
import type { DocumentSummary } from '../../types/v6'

/** How many Documents each dashboard block shows before its count takes over. */
export const DASHBOARD_SECTION_LIMIT = 5

/** The "due soon" window, counted in calendar days from today. */
export const DUE_SOON_WINDOW_DAYS = 7

export type DashboardSection = {
  /** The Documents the block renders, capped at `DASHBOARD_SECTION_LIMIT`. */
  documents: DocumentSummary[]
  /** Every Document that matches the block, including the ones not shown. */
  total: number
}

export type DashboardSections = {
  highPriority: DashboardSection
  inProgress: DashboardSection
  dueSoon: DashboardSection
  overdue: DashboardSection
  recentlyEdited: DashboardSection
}

/** A done Document is no longer pending, but it still counts as edited. */
function isOpen(document: DocumentSummary): boolean {
  return document.status !== 'done'
}

/** Undated Documents go after the dated ones instead of before them. */
function dueOrLatest(document: DocumentSummary): number {
  return document.due ?? Number.POSITIVE_INFINITY
}

function compareByDueThenUpdated(
  a: DocumentSummary,
  b: DocumentSummary
): number {
  const dueA = dueOrLatest(a)
  const dueB = dueOrLatest(b)
  if (dueA !== dueB) return dueA - dueB
  return b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)
}

function toSection(documents: DocumentSummary[]): DashboardSection {
  return {
    documents: documents.slice(0, DASHBOARD_SECTION_LIMIT),
    total: documents.length
  }
}

/**
 * The Home dashboard reads the same summaries as the Views, scoped to the
 * active Space by the store. It only selects and orders them: no body is read
 * and no extra query runs.
 */
export function selectDashboardSections(
  documents: DocumentSummary[],
  now: number = Date.now()
): DashboardSections {
  const today = startOfDay(now).getTime()
  const dueSoonEnd = endOfDay(addDays(new Date(now), DUE_SOON_WINDOW_DAYS)).getTime()
  // The dashboard is a task overview: notes and journal entries never appear.
  const tasks = documents.filter((document) => document.type === 'task')
  const open = tasks.filter(isOpen)

  return {
    highPriority: toSection(
      open
        .filter((document) => document.priority === 'high')
        .sort(compareByDueThenUpdated)
    ),
    inProgress: toSection(
      open
        .filter((document) => document.status === 'doing')
        .sort(compareByDueThenUpdated)
    ),
    dueSoon: toSection(
      open
        .filter(
          (document) =>
            document.due !== null &&
            document.due >= today &&
            document.due <= dueSoonEnd
        )
        .sort(compareByDueThenUpdated)
    ),
    overdue: toSection(
      open
        .filter((document) => document.due !== null && document.due < today)
        .sort(compareByDueThenUpdated)
    ),
    recentlyEdited: toSection(
      [...tasks].sort(
        (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)
      )
    )
  }
}
