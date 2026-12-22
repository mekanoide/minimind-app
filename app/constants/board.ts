import type { BoardColumn } from '../../types/board'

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
