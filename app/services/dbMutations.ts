import type { MinimindDB } from '../../types/database'
import { onActiveDatabaseChange } from './db'

type MutableTable = 'documents' | 'space_labels' | 'spaces'

/**
 * Calls `onMutation` on any create/update/delete of `tables`, without reading
 * rows. The hooks are re-attached when the active database switches, matching
 * how `dbLiveQuery` follows account scope changes.
 */
export function watchTableMutations(
  database: MinimindDB,
  tables: readonly MutableTable[],
  onMutation: () => void
): () => void {
  const subscribe = (): (() => void) => {
    const cleanups: Array<() => void> = []
    for (const tableName of tables) {
      const table = database.table(tableName)
      const handler = (): void => {
        onMutation()
      }
      for (const event of ['creating', 'updating', 'deleting'] as const) {
        table.hook(event, handler)
        cleanups.push(() => {
          table.hook(event).unsubscribe(handler)
        })
      }
    }
    return () => {
      for (const cleanup of cleanups) cleanup()
    }
  }

  let stop = subscribe()
  const stopWatchingScope = onActiveDatabaseChange(() => {
    stop()
    stop = subscribe()
  })

  return () => {
    stop()
    stopWatchingScope()
  }
}
