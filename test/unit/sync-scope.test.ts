import { describe, expect, it } from 'vite-plus/test'
import {
  SHARED_CONTENT_TABLES,
  SPACE_SYNCED_TABLES,
  isSpaceSyncedContent
} from '../../app/utils/syncScope'

const shared = new Set(['space-shared'])

describe('isSpaceSyncedContent', () => {
  it('excludes a note of a shared Space from the v5 channel', () => {
    expect(
      isSpaceSyncedContent('notes', { contextId: 'space-shared' }, shared)
    ).toBe(true)
  })

  it('keeps local notes on the v5 channel', () => {
    expect(
      isSpaceSyncedContent('notes', { contextId: 'space-local' }, shared)
    ).toBe(false)
    expect(isSpaceSyncedContent('notes', { contextId: undefined }, shared)).toBe(
      false
    )
    expect(isSpaceSyncedContent('notes', null, shared)).toBe(false)
  })

  it('excludes every table the Space bridge covers', () => {
    for (const table of ['notes', 'tasks', 'lists', 'entries']) {
      expect(
        isSpaceSyncedContent(table, { contextId: 'space-shared' }, shared)
      ).toBe(true)
    }
  })

  it('keeps labels and Spaces on the v5 channel', () => {
    for (const table of ['labels', 'contexts']) {
      expect(
        isSpaceSyncedContent(table, { contextId: 'space-shared' }, shared)
      ).toBe(false)
    }
  })

  it('covers exactly the tables the bridge maps payloads for', () => {
    expect([...SPACE_SYNCED_TABLES].sort()).toEqual(
      [...SHARED_CONTENT_TABLES].sort()
    )
    expect(SHARED_CONTENT_TABLES).toEqual(['notes', 'tasks', 'lists', 'entries'])
  })
})
