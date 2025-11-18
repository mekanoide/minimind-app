export type SortOrder = 'asc' | 'desc'

export type NoteSortOption = 'modification' | 'creation' | 'title'
export type TaskSortOption =
  | 'due_date'
  | 'priority'
  | 'creation'
  | 'modification'
  | 'status'
export type ListSortOption =
  | 'modification'
  | 'creation'
  | 'name'
  | 'items_count'

export type SortByOption = NoteSortOption | TaskSortOption | ListSortOption

export type SortConfig = {
  by: SortByOption
  order: SortOrder
}
