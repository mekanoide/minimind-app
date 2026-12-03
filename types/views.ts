import type { SortOrder } from './sorting'

/** Presentation of the Cards View. Flow and Board have a single layout. */
export type DocumentLayout = 'grid' | 'list'

/** Fields the Cards View can sort by. */
export type DocumentSortField = 'creation' | 'title' | 'updated'

export type DocumentSort = {
  by: DocumentSortField
  order: SortOrder
}
