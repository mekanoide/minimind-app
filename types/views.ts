import type { SortOrder } from './sorting'

/** Presentation of the Documents View. Journal and Tasks have a single layout. */
export type DocumentLayout = 'grid' | 'list'

/** Fields the Documents View can sort by. */
export type DocumentSortField = 'creation' | 'title' | 'updated'

export type DocumentSort = {
  by: DocumentSortField
  order: SortOrder
}
