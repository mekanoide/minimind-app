import { addDays } from 'date-fns'
import type { DocumentSummary, Space } from '../../types/v6'
import { boardStatusLabelKey } from './board'
import { HIGH_PRIORITY_ICON } from '../constants/priorities'
import { startOfLocalDay } from './document-views'
import { markdownToText } from './markdown-stats'
import type { DeadlineDocument, SharedSpaceNotification } from './dashboard'

export type HomeItem =
  | { kind: 'deadline'; document: DeadlineDocument }
  | { kind: 'notification'; notification: SharedSpaceNotification }

export type HomeTextKey = {
  key: string
  params?: Record<string, HomeTextParam>
}

/** Params may be literals (including numbers) or nested translation keys. */
export type HomeTextParam = string | number | HomeTextKey

/** A literal string is already text; an object is a translation key + params. */
export type HomeText = string | HomeTextKey

export type HomeItemContext = {
  now: number
  locale: string
}

export type HomeIconTone = 'primary' | 'muted' | 'warning'

export type HomeTitleEmphasis = 'title' | 'content'

export type HomeRowSurface = 'link' | 'notice'

export type HomeAction =
  | {
      kind: 'navigate'
      to: string
      label: HomeText
      emphasis: 'primary' | 'outline'
    }
  | {
      kind: 'review'
      space: Space
      label: HomeText
      emphasis: 'primary'
    }
  | {
      kind: 'dismiss_invitation'
      label: HomeText
      emphasis: 'outline'
    }

export type HomeTrailing =
  | {
      kind: 'deadline'
      due: number
      label: HomeText
      overdue: boolean
    }
  | { kind: 'action'; action: HomeAction }

export type HomeRow = {
  key: string
  to?: string
  surface: HomeRowSurface
  icon: { name: string; tone: HomeIconTone }
  title: HomeText
  titleEmphasis: HomeTitleEmphasis
  subtitle: HomeText | null
  trailing: HomeTrailing
}

function formatDate(timestamp: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
    timestamp
  )
}

/**
 * A Document without a title is identified by its content, not a generic
 * placeholder. The excerpt is already bounded, and stripping Markdown keeps
 * the first lines readable as a name.
 */
function documentName(document: DocumentSummary): {
  title: HomeText
  emphasis: HomeTitleEmphasis
} {
  const title = document.title.trim()
  if (title) return { title, emphasis: 'title' }
  const content = markdownToText(document.excerpt).replace(/\s+/g, ' ').trim()
  if (content) return { title: content, emphasis: 'content' }
  return {
    title: { key: `dashboard.activity.${document.type}` },
    emphasis: 'content'
  }
}

function deadlineRow(
  document: DeadlineDocument,
  context: HomeItemContext
): HomeRow {
  const name = documentName(document)
  const today = startOfLocalDay(context.now)
  const tomorrow = startOfLocalDay(
    addDays(new Date(context.now), 1).getTime()
  )
  const overdue = document.due < today

  let label: HomeText
  if (overdue) {
    label = {
      key: 'dashboard.overdue_on',
      params: { date: formatDate(document.due, context.locale) }
    }
  } else if (document.due === today) {
    label = { key: 'today' }
  } else if (document.due === tomorrow) {
    label = { key: 'tomorrow' }
  } else {
    label = formatDate(document.due, context.locale)
  }

  return {
    key: `deadline:${document.id}`,
    to: `/d/${document.id}`,
    surface: 'link',
    icon: {
      name: document.priority
        ? HIGH_PRIORITY_ICON
        : 'i-iconoven-task-clock',
      tone: document.priority ? 'primary' : 'muted'
    },
    title: name.title,
    titleEmphasis: name.emphasis,
    subtitle: { key: boardStatusLabelKey(document.status) },
    trailing: {
      kind: 'deadline',
      due: document.due,
      label,
      overdue
    }
  }
}

function notificationRow(notification: SharedSpaceNotification): HomeRow {
  if (notification.kind === 'invitation') {
    const approved = notification.status === 'approved'
    return {
      key: `notification:${notification.id}`,
      surface: 'notice',
      icon: approved
        ? { name: 'i-iconoven-mail-check', tone: 'primary' }
        : { name: 'i-iconoven-mail-x', tone: 'muted' },
      title: {
        key: approved
          ? 'dashboard.invitation_approved'
          : 'dashboard.invitation_rejected'
      },
      titleEmphasis: 'title',
      subtitle: {
        key: approved
          ? 'dashboard.invitation_approved_body'
          : 'dashboard.invitation_rejected_body'
      },
      trailing: {
        kind: 'action',
        action: approved
          ? {
              kind: 'navigate',
              to: '/join',
              label: { key: 'join.action' },
              emphasis: 'primary'
            }
          : {
              kind: 'dismiss_invitation',
              label: { key: 'dashboard.dismiss' },
              emphasis: 'outline'
            }
      }
    }
  }

  if (notification.kind === 'request') {
    return {
      key: `notification:${notification.id}`,
      surface: 'notice',
      icon: { name: 'i-iconoven-user-plus', tone: 'primary' },
      title: notification.space.name,
      titleEmphasis: 'title',
      subtitle: {
        key: 'dashboard.pending_requests',
        params: { count: notification.count }
      },
      trailing: {
        kind: 'action',
        action: {
          kind: 'review',
          space: notification.space,
          label: { key: 'dashboard.review_requests' },
          emphasis: 'primary'
        }
      }
    }
  }

  return {
    key: `notification:${notification.id}`,
    surface: 'notice',
    icon: { name: 'i-iconoven-lock', tone: 'warning' },
    title: notification.space.name,
    titleEmphasis: 'title',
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
  }
}

export function buildHomeItem(
  item: HomeItem,
  context: HomeItemContext
): HomeRow {
  switch (item.kind) {
    case 'deadline':
      return deadlineRow(item.document, context)
    case 'notification':
      return notificationRow(item.notification)
  }
}
