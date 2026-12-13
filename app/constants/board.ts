import type { DocumentStatus } from '../../types/v6'

/**
 * A Board column groups Documents by status. `null` is the unstatused inbox:
 * every Document appears in exactly one column.
 */
export type BoardStatus = DocumentStatus

export type BoardColumn = {
  status: BoardStatus
  /** i18n key of the column title. */
  labelKey: string
  icon: string
}

/** A column's order after a drop, ready to persist as `position`. */
export type BoardOrder = {
  status: BoardStatus
  ids: string[]
}

export const BOARD_COLUMNS: readonly BoardColumn[] = [
  { status: null, labelKey: 'views.no_status', icon: 'i-iconoven-square' },
  { status: 'todo', labelKey: 'tasks.pending', icon: 'i-iconoven-circle' },
  { status: 'doing', labelKey: 'tasks.in_progress', icon: 'i-iconoven-progress-circle' },
  {
    status: 'done',
    labelKey: 'tasks.completed',
    icon: 'i-iconoven-check-circle'
  }
]

/** Label key for a status, including the unstatused column. */
export function boardStatusLabelKey(status: BoardStatus): string {
  return (
    BOARD_COLUMNS.find((column) => column.status === status)?.labelKey ??
    'views.no_status'
  )
}
