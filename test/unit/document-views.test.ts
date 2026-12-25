import { describe, expect, it } from 'vite-plus/test'
import {
  calendarDayToTimestamp,
  compareDocuments,
  filterDocumentsByDays,
  filterDocumentsByLabels,
  filterDocumentsByType,
  fromDateInputValue,
  groupDocumentsByDay,
  sortBoardColumn,
  nextBoardTopPosition,
  sortDocuments,
  startOfLocalDay,
  toDateInputValue
} from '../../app/utils/document-views'
import type { DocumentSummary } from '../../types/v6'

function makeDocument(
  id: string,
  overrides: Partial<DocumentSummary> = {}
): DocumentSummary {
  return {
    id,
    spaceId: 'space-1',
    type: 'document',
    title: id,
    excerpt: '',
    status: null,
    due: null,
    priority: false,
    position: null,
    favourite: false,
    labels: [],
    createdAt: 1_000,
    updatedAt: 1_000,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

describe('document view sorting', () => {
  const a = makeDocument('a', { title: 'Alpha', createdAt: 1, updatedAt: 30 })
  const b = makeDocument('b', { title: 'beta', createdAt: 2, updatedAt: 20 })
  const c = makeDocument('c', { title: 'Gamma', createdAt: 3, updatedAt: 10 })

  it('orders by creation in both directions', () => {
    expect(
      sortDocuments([a, b, c], { by: 'creation', order: 'desc' }).map(
        (document) => document.id
      )
    ).toEqual(['c', 'b', 'a'])
    expect(
      sortDocuments([a, b, c], { by: 'creation', order: 'asc' }).map(
        (document) => document.id
      )
    ).toEqual(['a', 'b', 'c'])
  })

  it('orders titles case-insensitively', () => {
    expect(
      sortDocuments([c, a, b], { by: 'title', order: 'asc' }).map(
        (document) => document.title
      )
    ).toEqual(['Alpha', 'beta', 'Gamma'])
  })

  it('orders by last update', () => {
    expect(
      sortDocuments([a, b, c], { by: 'updated', order: 'desc' }).map(
        (document) => document.id
      )
    ).toEqual(['a', 'b', 'c'])
  })

  it('breaks ties by the newest document, then the id', () => {
    const first = makeDocument('z', { createdAt: 5, updatedAt: 5 })
    const second = makeDocument('y', { createdAt: 5, updatedAt: 5 })

    expect(compareDocuments(first, second, { by: 'updated', order: 'asc' })).toBe(
      1
    )
  })
})

describe('document label filtering', () => {
  const work = makeDocument('work', { labels: ['work', 'urgent'] })
  const home = makeDocument('home', { labels: ['home'] })
  const loose = makeDocument('loose')

  it('keeps every Document when no label is selected', () => {
    expect(filterDocumentsByLabels([work, home, loose], [])).toEqual([
      work,
      home,
      loose
    ])
  })

  it('keeps the Documents that carry any of the selected labels', () => {
    expect(
      filterDocumentsByLabels([work, home, loose], ['home', 'urgent']).map(
        (document) => document.id
      )
    ).toEqual(['work', 'home'])
  })

  it('drops every Document when the selection matches none', () => {
    expect(filterDocumentsByLabels([work, home, loose], ['missing'])).toEqual([])
  })
})

describe('document type filtering', () => {
  it('keeps only the Documents that belong to one View collection', () => {
    const note = makeDocument('note', { type: 'document' })
    const journal = makeDocument('journal', { type: 'journal' })
    const task = makeDocument('task', { type: 'task' })

    expect(
      filterDocumentsByType([note, journal, task], 'journal').map(
        (document) => document.id
      )
    ).toEqual(['journal'])
  })
})

describe('document day groups', () => {
  it('groups by local day and keeps the incoming order', () => {
    const today = new Date(2026, 11, 1, 12)
    const yesterday = new Date(2026, 10, 30, 12)
    const documents = [
      makeDocument('today-2', { createdAt: today.getTime() + 1_000 }),
      makeDocument('today-1', { createdAt: today.getTime() }),
      makeDocument('yesterday', { createdAt: yesterday.getTime() })
    ]

    const groups = groupDocumentsByDay(documents)

    expect(groups.map((group) => group.documents.map((document) => document.id))).toEqual([
      ['today-2', 'today-1'],
      ['yesterday']
    ])
    expect(groups[0]?.day).toBe(startOfLocalDay(today.getTime()))
  })
})

describe('board columns', () => {
  it('uses the manual position first and falls back to newest first', () => {
    const positioned = makeDocument('positioned', { position: 1, createdAt: 1 })
    const newer = makeDocument('newer', { createdAt: 20 })
    const older = makeDocument('older', { createdAt: 10 })

    expect(
      sortBoardColumn([older, newer, positioned]).map((document) => document.id)
    ).toEqual(['positioned', 'newer', 'older'])
  })

  it('places a new card above the positioned column, and empty columns at 0', () => {
    expect(nextBoardTopPosition([2, 0, 1])).toBe(-1)
    expect(nextBoardTopPosition([null, 3])).toBe(2)
    expect(nextBoardTopPosition([null, null])).toBe(0)
    expect(nextBoardTopPosition([])).toBe(0)
    expect(nextBoardTopPosition([-1, 0])).toBe(-2)
  })
})

describe('calendar day filter', () => {
  it('maps a calendar day to local midnight', () => {
    const afternoon = new Date(2026, 11, 14, 15, 30).getTime()

    expect(calendarDayToTimestamp({ year: 2026, month: 12, day: 14 })).toBe(
      startOfLocalDay(afternoon)
    )
  })

  it('keeps only the Documents created on the selected days', () => {
    const day = new Date(2026, 11, 14, 9).getTime()
    const nextDay = new Date(2026, 11, 15, 9).getTime()
    const days = new Set([startOfLocalDay(day)])

    const kept = filterDocumentsByDays(
      [
        makeDocument('today-morning', { createdAt: day }),
        makeDocument('today-night', {
          createdAt: new Date(2026, 11, 14, 23).getTime()
        }),
        makeDocument('tomorrow', { createdAt: nextDay })
      ],
      days
    )

    expect(kept.map((document) => document.id)).toEqual([
      'today-morning',
      'today-night'
    ])
  })
})

describe('date input values', () => {
  it('round-trips a local day', () => {
    const value = '2026-12-01'
    const timestamp = fromDateInputValue(value)

    expect(timestamp).not.toBeNull()
    expect(toDateInputValue(timestamp)).toBe(value)
  })

  it('treats an empty value as no date', () => {
    expect(fromDateInputValue('')).toBeNull()
    expect(toDateInputValue(null)).toBe('')
  })
})
