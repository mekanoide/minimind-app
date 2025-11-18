import type { Context } from '../../types/context'

export const MAX_CONTEXTS = 6

export const DEFAULT_CONTEXTS: Partial<Context>[] = [
  {
    name: 'Personal',
    color: 'var(--color-context-rose)'
  },
  {
    name: 'Profesional',
    color: 'var(--color-context-green)'
  }
]
