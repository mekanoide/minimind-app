/** The built-in Views of ADR-0004, in the order the selector shows them. */
export type ViewId = 'documents' | 'journal' | 'tasks'

export type ViewDefinition = {
  id: ViewId
  /** Route of the View inside the app shell. */
  to: string
  /** i18n key of the navigation label. */
  labelKey: string
  icon: string
}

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

/** The View whose route matches `path`, ignoring trailing slashes. */
export function viewForPath(path: string): ViewDefinition | undefined {
  const normalized = path.replace(/\/+$/, '') || '/'
  return VIEWS.find((view) => view.to === normalized)
}
