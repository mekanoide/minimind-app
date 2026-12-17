import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vite-plus/test'
import {
  activateAccountDatabase,
  activateLocalDatabase,
  db
} from '../../app/services/db'
import { dbLiveQuery } from '../../app/services/dbLiveQuery'

const CONTEXT_ID = 'live-query-scope'

function note(id: string) {
  return {
    id,
    contextId: CONTEXT_ID,
    title: id,
    content: '',
    preview: '',
    favourite: false,
    labels: [],
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null
  } as never
}

/**
 * Subscribes to the notes of the probe Space and records every emission; the
 * promise settles on the first emission that satisfies `until`.
 */
function collect(until: (ids: string[]) => boolean) {
  const emissions: string[][] = []
  const settled = Promise.withResolvers<void>()
  const subscription = dbLiveQuery(() =>
    db.notes.where('contextId').equals(CONTEXT_ID).toArray()
  ).subscribe((rows) => {
    const ids = (rows as Array<{ id: string }>).map((row) => row.id)
    emissions.push(ids)
    if (until(ids)) settled.resolve()
  })
  return { emissions, settled: settled.promise, subscription }
}

describe('dbLiveQuery', () => {
  it('rebinds to the account database when the scope switches', async () => {
    await activateLocalDatabase()
    const { emissions, settled, subscription } = collect((ids) =>
      ids.includes('note-after-switch')
    )

    // The switch used to leave the subscription pointing at the local-only
    // database: everything written afterwards stayed invisible to the UI.
    await activateAccountDatabase('live-query-scope-user')
    await db.notes.add(note('note-after-switch'))
    await settled

    expect(emissions.at(-1)).toEqual(['note-after-switch'])
    subscription.unsubscribe()
  })

  it('stops emitting once unsubscribed', async () => {
    await activateAccountDatabase('live-query-scope-user')
    await db.notes.clear()
    const first = collect((ids) => ids.includes('note-before-unsubscribe'))
    await db.notes.add(note('note-before-unsubscribe'))
    await first.settled
    const seen = first.emissions.length
    first.subscription.unsubscribe()

    const second = collect((ids) => ids.includes('note-after-unsubscribe'))
    await db.notes.add(note('note-after-unsubscribe'))
    await second.settled

    expect(first.emissions.length).toBe(seen)
    expect([...(second.emissions.at(-1) ?? [])].sort()).toEqual([
      'note-after-unsubscribe',
      'note-before-unsubscribe'
    ])
    second.subscription.unsubscribe()
  })

  it('only re-emits when a watched preference key range changes', async () => {
    await activateLocalDatabase()
    await db.preferences.clear()
    const emissions: number[] = []
    const firstEmission = Promise.withResolvers<void>()
    const roleEmission = Promise.withResolvers<void>()
    const subscription = dbLiveQuery(() =>
      db.preferences.where('key').startsWith('space_role:').toArray()
    ).subscribe((rows) => {
      emissions.push(rows.length)
      if (rows.length === 0) firstEmission.resolve()
      if (rows.length === 1) roleEmission.resolve()
    })
    await firstEmission.promise

    await db.preferences.put({ key: 'doc_sync:doc-1', value: '{}' }, 'doc_sync:doc-1')
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(emissions).toEqual([0])

    await db.preferences.put(
      { key: 'space_role:space-1', value: 'owner' },
      'space_role:space-1'
    )
    await roleEmission.promise
    expect(emissions).toEqual([0, 1])

    subscription.unsubscribe()
    await db.preferences.clear()
  })
})
