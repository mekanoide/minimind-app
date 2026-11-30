/** The built-in Views of ADR-0004, in the order the selector shows them. */
export type ViewId = 'cards' | 'flow' | 'tasks'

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
    id: 'cards',
    to: '/',
    labelKey: 'views.cards',
    icon: 'i-tabler-layout-grid'
  },
  {
    id: 'flow',
    to: '/flow',
    labelKey: 'views.flow',
    icon: 'i-tabler-list-details'
  },
  {
    id: 'tasks',
    to: '/tasks',
    labelKey: 'views.tasks',
    icon: 'i-tabler-layout-kanban'
  }
]

/** The View whose route matches `path`, ignoring trailing slashes. */
export function viewForPath(path: string): ViewDefinition | undefined {
  const normalized = path.replace(/\/+$/, '') || '/'
  return VIEWS.find((view) => view.to === normalized)
}
