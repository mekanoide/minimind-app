import type { BoardStatus } from '../../types/board'
import { BOARD_COLUMNS } from '../constants/board'

/** Label key for a Task status. */
export function boardStatusLabelKey(status: BoardStatus): string {
  return BOARD_COLUMNS.find((column) => column.status === status)?.labelKey ?? 'tasks.ideas'
}
