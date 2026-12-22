import type { ViewDefinition } from '../../types/views'

/** The built-in Views of ADR-0004, in the order the selector shows them. */
export const VIEWS: readonly ViewDefinition[] = [
  {
    id: 'documents',
    to: '/documents',
    labelKey: 'views.documents',
    icon: 'i-iconoven-dashboard'
  },
  {
    id: 'journal',
    to: '/journal',
    labelKey: 'views.journal',
    icon: 'i-iconoven-timeline-posts'
  },
  {
    id: 'tasks',
    to: '/tasks',
    labelKey: 'views.tasks',
    icon: 'i-iconoven-kanban'
  }
]
