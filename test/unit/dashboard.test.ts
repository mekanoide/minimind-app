import { describe, expect, it } from 'vite-plus/test'
import {
  DASHBOARD_SECTION_LIMIT,
  selectDashboardSections
} from '../../app/utils/dashboard'
import type { DocumentSummary } from '../../types/v6'

/** Local noon, so every offset lands on a predictable local day. */
const NOW = new Date(2026, 0, 15, 12, 0, 0).getTime()

function day(offset: number): number {
  return new Date(2026, 0, 15 + offset).getTime()
}

function makeDocument(
  overrides: Partial<DocumentSummary> = {}
): DocumentSummary {
  return {
    id: 'doc-1',
    spaceId: 'space-1',
    type: 'task',
    title: 'Document',
    excerpt: '',
    status: 'idea',
    due: null,
    priority: null,
    position: null,
    favourite: false,
    labels: [],
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

describe('dashboard sections', () => {
  it('ignores notes and journal entries', () => {
    const note = makeDocument({
      id: 'note',
      type: 'document',
      priority: 'high',
      updatedAt: 50
    })
    const journal = makeDocument({
      id: 'journal',
      type: 'journal',
      status: 'doing',
      updatedAt: 60
    })

    const sections = selectDashboardSections([note, journal], NOW)

    expect(sections.highPriority.documents).toEqual([])
    expect(sections.inProgress.documents).toEqual([])
    expect(sections.recentlyEdited.documents).toEqual([])
  })

  it('keeps done Documents out of the pending blocks but not out of the recent ones', () => {
    const done = makeDocument({
      id: 'done',
      status: 'done',
      priority: 'high',
      due: day(1)
    })
    const sections = selectDashboardSections([done], NOW)

    expect(sections.highPriority.documents).toHaveLength(0)
    expect(sections.inProgress.documents).toHaveLength(0)
    expect(sections.dueSoon.documents).toHaveLength(0)
    expect(sections.overdue.documents).toHaveLength(0)
    expect(sections.recentlyEdited.documents.map((document) => document.id)).toEqual([
      'done'
    ])
  })

  it('orders high priority by due date and leaves undated Documents last', () => {
    const later = makeDocument({ id: 'later', priority: 'high', due: day(2) })
    const undated = makeDocument({
      id: 'undated',
      priority: 'high',
      updatedAt: 1
    })
    const undatedNewer = makeDocument({
      id: 'undated-newer',
      priority: 'high',
      updatedAt: 2
    })
    const sooner = makeDocument({ id: 'sooner', priority: 'high', due: day(1) })

    const sections = selectDashboardSections(
      [undated, later, sooner, undatedNewer],
      NOW
    )

    expect(
      sections.highPriority.documents.map((document) => document.id)
    ).toEqual(['sooner', 'later', 'undated-newer', 'undated'])
  })

  it('splits overdue from the seven-day window', () => {
    const yesterday = makeDocument({ id: 'yesterday', due: day(-1) })
    const today = makeDocument({ id: 'today', due: day(0) })
    const lastDay = makeDocument({ id: 'last-day', due: day(7) })
    const tooLate = makeDocument({ id: 'too-late', due: day(8) })

    const sections = selectDashboardSections(
      [yesterday, today, lastDay, tooLate],
      NOW
    )

    expect(sections.overdue.documents.map((document) => document.id)).toEqual([
      'yesterday'
    ])
    expect(sections.dueSoon.documents.map((document) => document.id)).toEqual([
      'today',
      'last-day'
    ])
  })

  it('shows in-progress Documents ordered by due date', () => {
    const undated = makeDocument({ id: 'undated', status: 'doing' })
    const due = makeDocument({ id: 'due', status: 'doing', due: day(3) })

    const sections = selectDashboardSections([undated, due], NOW)

    expect(sections.inProgress.documents.map((document) => document.id)).toEqual([
      'due',
      'undated'
    ])
  })

  it('caps each block and still reports the full count', () => {
    const documents = Array.from(
      { length: DASHBOARD_SECTION_LIMIT + 2 },
      (_, index) =>
        makeDocument({
          id: `doc-${index}`,
          priority: 'high',
          updatedAt: index
        })
    )

    const sections = selectDashboardSections(documents, NOW)

    expect(sections.highPriority.documents).toHaveLength(
      DASHBOARD_SECTION_LIMIT
    )
    expect(sections.highPriority.total).toBe(DASHBOARD_SECTION_LIMIT + 2)
  })

  it('orders recently edited by the latest write', () => {
    const older = makeDocument({ id: 'older', updatedAt: 10 })
    const newer = makeDocument({ id: 'newer', updatedAt: 20 })

    const sections = selectDashboardSections([older, newer], NOW)

    expect(
      sections.recentlyEdited.documents.map((document) => document.id)
    ).toEqual(['newer', 'older'])
  })
})
