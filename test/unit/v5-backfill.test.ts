import { describe, expect, it, vi } from 'vite-plus/test'
import { backfillSpaceLabels } from '../../app/services/v5-backfill'
import type { MinimindDB } from '../../types/database'
import type { Label as V5Label } from '../../types/content'
import type { Label as V6Label } from '../../types/v6'

function v5Label(overrides: Partial<V5Label> = {}): V5Label {
  return {
    id: 'label-1',
    contextId: 'space-1',
    name: 'work',
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

function database(input: {
  labels: V5Label[]
  existing?: Array<V6Label | undefined>
  marker?: string
}) {
  const bulkPut = vi.fn().mockResolvedValue(undefined)
  const put = vi.fn().mockResolvedValue(undefined)
  const toArray = vi.fn().mockResolvedValue(input.labels)
  const db = {
    labels: { toArray },
    space_labels: {
      bulkGet: vi.fn().mockResolvedValue(input.existing ?? []),
      bulkPut
    },
    preferences: {
      get: vi.fn().mockResolvedValue(
        input.marker === undefined ? undefined : { key: 'm', value: input.marker }
      ),
      put
    }
  } as unknown as MinimindDB
  return { db, bulkPut, put, toArray }
}

describe('backfillSpaceLabels', () => {
  it('copies the v5 labels the cutover never projected, mapping contextId to spaceId', async () => {
    const { db, bulkPut } = database({ labels: [v5Label()] })

    expect(await backfillSpaceLabels(db)).toBe(1)
    expect(bulkPut).toHaveBeenCalledWith([
      {
        id: 'label-1',
        spaceId: 'space-1',
        name: 'work',
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
        syncedAt: null
      }
    ])
  })

  it('never overwrites a label that already exists in space_labels', async () => {
    const existing: V6Label = {
      id: 'label-1',
      spaceId: 'space-1',
      name: 'renamed after the cutover',
      createdAt: 1,
      updatedAt: 9,
      deletedAt: null,
      syncedAt: 9
    }
    const { db, bulkPut } = database({
      labels: [v5Label()],
      existing: [existing]
    })

    expect(await backfillSpaceLabels(db)).toBe(0)
    expect(bulkPut).not.toHaveBeenCalled()
  })

  it('skips the scan once its marker is current', async () => {
    const { db, toArray } = database({ labels: [v5Label()], marker: '1' })

    expect(await backfillSpaceLabels(db)).toBe(0)
    expect(toArray).not.toHaveBeenCalled()
  })
})
