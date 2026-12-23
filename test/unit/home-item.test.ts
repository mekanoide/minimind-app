import { describe, expect, it } from 'vite-plus/test'
import type { DocumentSummary, Space } from '../../types/v6'
import type {
  DeadlineDocument,
  SharedSpaceNotification
} from '../../app/utils/dashboard'
import {
  buildHomeItem,
  type HomeItemContext
} from '../../app/utils/home-item'

/** Local noon, so every offset lands on a predictable local day. */
const NOW = new Date(2026, 0, 15, 12, 0, 0).getTime()
const CONTEXT: HomeItemContext = { now: NOW, locale: 'en-GB' }

function day(offset: number): number {
  return new Date(2026, 0, 15 + offset).getTime()
}

function makeDocument(
  overrides: Partial<DocumentSummary> = {}
): DocumentSummary {
  return {
    id: 'doc-1',
    spaceId: 'space-1',
    type: 'document',
    title: 'Document',
    excerpt: '',
    status: null,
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

function makeDeadline(
  overrides: Partial<DeadlineDocument> = {}
): DeadlineDocument {
  return makeDocument({
    type: 'task',
    status: 'todo',
    due: day(1),
    ...overrides
  }) as DeadlineDocument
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

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(
    timestamp
  )
}

describe('buildHomeItem · deadline', () => {
  it('links the Document and carries status, priority and due metadata', () => {
    const row = buildHomeItem(
      {
        kind: 'deadline',
        document: makeDeadline({
          id: 'task-1',
          title: 'Pay rent',
          status: 'doing',
          priority: true,
          due: day(1)
        })
      },
      CONTEXT
    )

    expect(row).toMatchObject({
      key: 'deadline:task-1',
      to: '/d/task-1',
      surface: 'link',
      icon: { name: 'i-iconoven-fire', tone: 'primary' },
      title: 'Pay rent',
      titleEmphasis: 'title',
      subtitle: { key: 'tasks.in_progress' },
      trailing: {
        kind: 'deadline',
        due: day(1),
        overdue: false,
        label: { key: 'tomorrow' }
      }
    })
  })

  it('selects today, upcoming date and overdue labels with a formatted date', () => {
    const todayRow = buildHomeItem(
      { kind: 'deadline', document: makeDeadline({ due: day(0) }) },
      CONTEXT
    )
    const upcomingRow = buildHomeItem(
      { kind: 'deadline', document: makeDeadline({ due: day(3) }) },
      CONTEXT
    )
    const overdueDue = day(-2)
    const overdueRow = buildHomeItem(
      { kind: 'deadline', document: makeDeadline({ due: overdueDue }) },
      CONTEXT
    )

    expect(todayRow.trailing).toMatchObject({
      kind: 'deadline',
      label: { key: 'today' }
    })
    expect(upcomingRow.trailing).toMatchObject({
      kind: 'deadline',
      label: formatDate(day(3))
    })
    expect(overdueRow.trailing).toMatchObject({
      kind: 'deadline',
      overdue: true,
      label: {
        key: 'dashboard.overdue_on',
        params: { date: formatDate(overdueDue) }
      }
    })
  })

  it('uses content as a quiet title and falls back to the type label', () => {
    const contentRow = buildHomeItem(
      {
        kind: 'deadline',
        document: makeDeadline({
          title: '   ',
          excerpt: '# Call **plumber**\n\nBefore Friday'
        })
      },
      CONTEXT
    )
    const emptyRow = buildHomeItem(
      {
        kind: 'deadline',
        document: makeDeadline({ title: '', excerpt: '   ' })
      },
      CONTEXT
    )

    expect(contentRow.title).toBe('Call plumber Before Friday')
    expect(contentRow.titleEmphasis).toBe('content')
    expect(emptyRow.title).toEqual({ key: 'dashboard.activity.task' })
    expect(emptyRow.titleEmphasis).toBe('content')
  })
})

describe('buildHomeItem · notification', () => {
  it('builds an approved invitation notice with a join action', () => {
    const row = buildHomeItem(
      {
        kind: 'notification',
        notification: { id: 'invitation', kind: 'invitation', status: 'approved' }
      },
      CONTEXT
    )

    expect(row).toMatchObject({
      key: 'notification:invitation',
      surface: 'notice',
      icon: { name: 'i-iconoven-mail-check', tone: 'primary' },
      title: { key: 'dashboard.invitation_approved' },
      titleEmphasis: 'title',
      subtitle: { key: 'dashboard.invitation_approved_body' },
      trailing: {
        kind: 'action',
        action: {
          kind: 'navigate',
          to: '/join',
          label: { key: 'join.action' },
          emphasis: 'primary'
        }
      }
    })
    expect(row.to).toBeUndefined()
  })

  it('builds a rejected invitation notice with a dismiss action', () => {
    const row = buildHomeItem(
      {
        kind: 'notification',
        notification: { id: 'invitation', kind: 'invitation', status: 'rejected' }
      },
      CONTEXT
    )

    expect(row).toMatchObject({
      key: 'notification:invitation',
      surface: 'notice',
      icon: { name: 'i-iconoven-mail-x', tone: 'muted' },
      title: { key: 'dashboard.invitation_rejected' },
      subtitle: { key: 'dashboard.invitation_rejected_body' },
      trailing: {
        kind: 'action',
        action: {
          kind: 'dismiss_invitation',
          label: { key: 'dashboard.dismiss' },
          emphasis: 'outline'
        }
      }
    })
  })

  it('builds a join request notice with a review action for its Space', () => {
    const space = makeSpace({ id: 'team', name: 'Team' })
    const notification: SharedSpaceNotification = {
      id: 'request:team',
      kind: 'request',
      space,
      count: 2
    }

    const row = buildHomeItem(
      { kind: 'notification', notification },
      CONTEXT
    )

    expect(row).toMatchObject({
      key: 'notification:request:team',
      surface: 'notice',
      icon: { name: 'i-iconoven-user-plus', tone: 'primary' },
      title: 'Team',
      subtitle: {
        key: 'dashboard.pending_requests',
        params: { count: 2 }
      },
      trailing: {
        kind: 'action',
        action: {
          kind: 'review',
          space,
          label: { key: 'dashboard.review_requests' },
          emphasis: 'primary'
        }
      }
    })
  })

  it('builds a read-only notice with a manage action', () => {
    const space = makeSpace({ id: 'lost', name: 'Old team' })
    const notification: SharedSpaceNotification = {
      id: 'read-only:lost',
      kind: 'read_only',
      space
    }

    const row = buildHomeItem(
      { kind: 'notification', notification },
      CONTEXT
    )

    expect(row).toMatchObject({
      key: 'notification:read-only:lost',
      surface: 'notice',
      icon: { name: 'i-iconoven-lock', tone: 'warning' },
      title: 'Old team',
      subtitle: { key: 'dashboard.read_only_notice' },
      trailing: {
        kind: 'action',
        action: {
          kind: 'navigate',
          to: '/spaces',
          label: { key: 'dashboard.manage_spaces' },
          emphasis: 'outline'
        }
      }
    })
  })
})
