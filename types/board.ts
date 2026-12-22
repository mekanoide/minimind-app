import type { TaskStatus } from './v6'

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
