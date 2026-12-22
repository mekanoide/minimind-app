import { describe, expect, it } from 'vite-plus/test'
import {
  HOME_ACTIVITY_LIMIT,
  selectCloseDeadlines,
  selectRecentActivity,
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

describe('home recent activity', () => {
  it('merges Documents and Spaces newest first and tags creation', () => {
    const spaceWork = makeSpace({ id: 'work', updatedAt: 10 })
    const spaceOlder = makeSpace({ id: 'life', createdAt: 4, updatedAt: 4 })
    const created = makeDocument({
      id: 'created',
      spaceId: 'work',
      createdAt: 20,
      updatedAt: 20
    })
    const updated = makeDocument({
      id: 'updated',
      spaceId: 'work',
      createdAt: 1,
      updatedAt: 30
    })

    const entries = selectRecentActivity(
      [created, updated],
      [spaceWork, spaceOlder]
    )

    expect(entries.map((entry) => `${entry.kind}:${entry.id}`)).toEqual([
      'document:updated',
      'document:created',
      'space:work',
      'space:life'
    ])
    expect(entries[0]).toMatchObject({ change: 'updated' })
    expect(entries[1]).toMatchObject({ change: 'created' })
    expect(entries[2]).toMatchObject({ change: 'updated' })
    expect(entries[3]).toMatchObject({ change: 'created' })
  })

  it('drops deleted Documents and Documents of deleted Spaces', () => {
    const active = makeSpace({ id: 'active' })
    const deletedSpace = makeSpace({ id: 'gone', deletedAt: NOW })
    const entries = selectRecentActivity(
      [
        makeDocument({ id: 'kept', spaceId: 'active' }),
        makeDocument({ id: 'orphan', spaceId: 'gone' }),
        makeDocument({ id: 'removed', spaceId: 'active', deletedAt: NOW })
      ],
      [active, deletedSpace]
    )

    expect(entries.map((entry) => `${entry.kind}:${entry.id}`)).toEqual([
      'document:kept',
      'space:active'
    ])
  })

  it('caps the feed at the requested limit', () => {
    const space = makeSpace({ id: 'space' })
    const documents = Array.from({ length: HOME_ACTIVITY_LIMIT + 2 }, (_, index) =>
      makeDocument({
        id: `doc-${index}`,
        spaceId: 'space',
        createdAt: index,
        updatedAt: index
      })
    )

    const entries = selectRecentActivity(documents, [space], HOME_ACTIVITY_LIMIT)

    expect(entries).toHaveLength(HOME_ACTIVITY_LIMIT)
    expect(entries[0]?.at).toBeGreaterThanOrEqual(entries[1]?.at ?? 0)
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

  it('adds read-only Spaces and a pending invitation', () => {
    const lost = makeSpace({ id: 'lost', name: 'Old team' })
    const deleted = makeSpace({ id: 'deleted', name: 'Gone', deletedAt: NOW })

    const notifications = selectSharedNotifications({
      spaces: [lost, deleted],
      ownerSpaceIds: new Set(),
      pendingRequests: {},
      readOnlySpaceIds: new Set([lost.id, deleted.id]),
      hasPendingInvitation: true
    })

    expect(notifications.map((notification) => notification.kind)).toEqual([
      'invitation',
      'read_only'
    ])
    expect(notifications[1]).toMatchObject({ space: lost })
  })
})
