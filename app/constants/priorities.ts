import type { Priority } from '../../types/content'

export type PriorityOption = {
  value: Exclude<Priority, null>
  icon: string
  labelKey: string
}

export const PRIORITY_OPTIONS: readonly PriorityOption[] = [
  { value: 'low', icon: 'i-iconoven-sleep', labelKey: 'priority.low' },
  { value: 'medium', icon: '', labelKey: 'priority.medium' },
  { value: 'high', icon: 'i-iconoven-fire', labelKey: 'priority.high' }
]
