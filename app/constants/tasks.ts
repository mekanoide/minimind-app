import type { DocumentStatus } from '../../types/v6'

/** A task is a Document with one of these three statuses (ADR-0004). */
export type TaskStatus = Exclude<DocumentStatus, null>

export const TASK_STATUSES: TaskStatus[] = ['todo', 'doing', 'done']

export const TASK_STATUS_LABEL_KEYS: Record<TaskStatus, string> = {
  todo: 'tasks.pending',
  doing: 'tasks.in_progress',
  done: 'tasks.completed'
}

export const TASK_STATUS_ICONS: Record<TaskStatus, string> = {
  todo: 'i-tabler-circle',
  doing: 'i-tabler-progress',
  done: 'i-tabler-circle-check'
}
