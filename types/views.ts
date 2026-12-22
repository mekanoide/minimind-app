import type { SortOrder } from './sorting'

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

/** Presentation of the Documents View. Journal and Tasks have a single layout. */
export type DocumentLayout = 'grid' | 'list'

/** Fields the Documents View can sort by. */
export type DocumentSortField = 'creation' | 'title' | 'updated'

export type DocumentSort = {
  by: DocumentSortField
  order: SortOrder
}
