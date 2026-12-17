import type { TaskStatus } from '../../types/v6'

/**
 * A Board column groups Tasks by status. Every Task belongs to exactly one
 * column; there is no unstatused inbox.
 */
export type BoardStatus = TaskStatus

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
  { status: 'idea', labelKey: 'tasks.ideas', icon: 'i-iconoven-lightbulb' },
  { status: 'todo', labelKey: 'tasks.ready', icon: 'i-iconoven-launch-tower' },
  { status: 'doing', labelKey: 'tasks.in_progress', icon: 'i-iconoven-rocket' },
  {
    status: 'done',
    labelKey: 'tasks.completed',
    icon: 'i-iconoven-planet'
  }
]

/** Label key for a Task status. */
export function boardStatusLabelKey(status: BoardStatus): string {
  return BOARD_COLUMNS.find((column) => column.status === status)?.labelKey ?? 'tasks.ideas'
}
