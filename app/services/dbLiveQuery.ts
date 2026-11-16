import { liveQuery } from 'dexie'
import { onActiveDatabaseChange } from './db'

export type DbLiveQueryObserver<T> = {
  next: (value: T) => void
  error?: (error: unknown) => void
}

export type DbLiveQuerySubscription = { unsubscribe: () => void }

export type DbLiveQuery<T> = {
  subscribe: (
    observer: DbLiveQueryObserver<T> | ((value: T) => void)
  ) => DbLiveQuerySubscription
}

/**
 * A Dexie live query that follows the active database.
 *
 * Dexie subscribes to the tables of the instance that ran the query, so a query
 * started on the local-only DB never fires again once the account DB becomes
 * active — the list keeps rendering the old database while writes go to the new
 * one. This wrapper re-runs the query on every switch, which re-emits the
 * current value and keeps every reader in step with `db`.
 */
export function dbLiveQuery<T>(
  query: () => T | Promise<T>
): DbLiveQuery<T> {
  return {
    subscribe(observer) {
      const sink: DbLiveQueryObserver<T> =
        typeof observer === 'function' ? { next: observer } : observer
      let inner: DbLiveQuerySubscription | null = null
      let closed = false

      const open = () => {
        inner = liveQuery(query).subscribe({
          next: (value) => sink.next(value),
          error: (error) => sink.error?.(error)
        })
      }

      open()
      const stopWatchingScope = onActiveDatabaseChange(() => {
        if (closed) return
        inner?.unsubscribe()
        open()
      })

      return {
        unsubscribe: () => {
          closed = true
          stopWatchingScope()
          inner?.unsubscribe()
          inner = null
        }
      }
    }
  }
}
