import { describe, expect, it } from 'vite-plus/test'
import {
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

  it('keeps tables without a Space channel on the v5 channel', () => {
    for (const table of ['tasks', 'lists', 'entries', 'labels', 'contexts']) {
      expect(
        isSpaceSyncedContent(table, { contextId: 'space-shared' }, shared)
      ).toBe(false)
    }
  })

  it('covers notes and nothing else yet', () => {
    expect([...SPACE_SYNCED_TABLES]).toEqual(['notes'])
  })
})
