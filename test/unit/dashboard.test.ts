import { describe, expect, it } from 'vite-plus/test'
import {
  selectCloseDeadlines,
  selectSharedNotifications
} from '../../app/utils/dashboard'
import type { DocumentSummary, Space } from '../../types/v6'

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
    status: 'todo',
    due: null,
    priority: false,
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

function makeSpace(overrides: Partial<Space> = {}): Space {
  return {
    id: 'space-1',
    name: 'Work',
    color: '01',
    isDefault: false,
    position: 0,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

describe('home deadlines', () => {
  it('keeps open Tasks due within the window, soonest first', () => {
    const yesterday = makeDocument({ id: 'yesterday', due: day(-1) })
    const today = makeDocument({ id: 'today', due: day(0) })
    const lastDay = makeDocument({ id: 'last-day', due: day(7) })
    const tooLate = makeDocument({ id: 'too-late', due: day(8) })
    const undated = makeDocument({ id: 'undated' })

    expect(
      selectCloseDeadlines(
        [tooLate, lastDay, undated, today, yesterday],
        NOW
      ).map((document) => document.id)
    ).toEqual(['yesterday', 'today', 'last-day'])
  })

  it('ignores done Tasks, other Document types and deleted rows', () => {
    const done = makeDocument({ id: 'done', status: 'done', due: day(1) })
    const note = makeDocument({ id: 'note', type: 'document', status: null, due: day(1) })
    const journal = makeDocument({ id: 'journal', type: 'journal', status: null, due: day(1) })
    const deleted = makeDocument({ id: 'deleted', due: day(1), deletedAt: NOW })

    expect(selectCloseDeadlines([done, note, journal, deleted], NOW)).toEqual([])
  })
})

describe('shared space notifications', () => {
  it('reports pending requests only for owned Spaces', () => {
    const owned = makeSpace({ id: 'owned', name: 'Team' })
    const member = makeSpace({ id: 'member', name: 'Shared with me' })

    const notifications = selectSharedNotifications({
      spaces: [owned, member],
      ownerSpaceIds: new Set([owned.id]),
      pendingRequests: { owned: 2, member: 4 },
      readOnlySpaceIds: new Set()
    })

    expect(notifications).toEqual([
      {
        id: 'request:owned',
        kind: 'request',
        space: owned,
        count: 2
      }
    ])
  })

  it('adds read-only Spaces and the answer to an invitation', () => {
    const lost = makeSpace({ id: 'lost', name: 'Old team' })
    const deleted = makeSpace({ id: 'deleted', name: 'Gone', deletedAt: NOW })

    const notifications = selectSharedNotifications({
      spaces: [lost, deleted],
      ownerSpaceIds: new Set(),
      pendingRequests: {},
      readOnlySpaceIds: new Set([lost.id, deleted.id]),
      invitationStatus: 'approved'
    })

    expect(notifications.map((notification) => notification.kind)).toEqual([
      'invitation',
      'read_only'
    ])
    expect(notifications[0]).toMatchObject({
      kind: 'invitation',
      status: 'approved'
    })
    expect(notifications[1]).toMatchObject({ space: lost })
  })

  it('does not notify while an invitation is still pending', () => {
    expect(
      selectSharedNotifications({
        spaces: [],
        ownerSpaceIds: new Set(),
        pendingRequests: {},
        readOnlySpaceIds: new Set()
      })
    ).toEqual([])
  })
})
