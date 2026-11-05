import { describe, it, expect } from 'vite-plus/test'
import { resolveUploadAction, shouldQueueForSync } from '../../app/utils/syncDecisions'

describe('resolveUploadAction', () => {
  const now = Date.now()

  describe('locally deleted item', () => {
    it('returns "delete-remote" when remote exists', () => {
      const result = resolveUploadAction(
        { deletedAt: now, syncedAt: now - 5000, updatedAt: now },
        true,
        now - 3000
      )
      expect(result).toBe('delete-remote')
    })

    it('returns "skip" when remote does not exist', () => {
      const result = resolveUploadAction(
        { deletedAt: now, syncedAt: now - 5000, updatedAt: now },
        false,
        null
      )
      expect(result).toBe('skip')
    })
  })

  describe('item missing from remote (not locally deleted)', () => {
    it('returns "delete-local" when item was previously synced (remote deletion)', () => {
      const result = resolveUploadAction(
        { deletedAt: null, syncedAt: now - 5000, updatedAt: now },
        false,
        null
      )
      expect(result).toBe('delete-local')
    })

    it('returns "insert" when item was never synced (new local item)', () => {
      const result = resolveUploadAction(
        { deletedAt: null, syncedAt: null, updatedAt: now },
        false,
        null
      )
      expect(result).toBe('insert')
    })
  })

  describe('both local and remote exist (not deleted)', () => {
    it('returns "update" when local is newer than remote', () => {
      const result = resolveUploadAction(
        { deletedAt: null, syncedAt: now - 5000, updatedAt: now },
        true,
        now - 3000
      )
      expect(result).toBe('update')
    })

    it('returns "mark-synced" when remote is newer or equal', () => {
      const result = resolveUploadAction(
        { deletedAt: null, syncedAt: now - 5000, updatedAt: now - 3000 },
        true,
        now
      )
      expect(result).toBe('mark-synced')
    })

    it('returns "mark-synced" when timestamps are equal', () => {
      const result = resolveUploadAction(
        { deletedAt: null, syncedAt: now - 5000, updatedAt: now },
        true,
        now
      )
      expect(result).toBe('mark-synced')
    })
  })
})

describe('shouldQueueForSync', () => {
  it('returns true for non-deleted items', () => {
    expect(shouldQueueForSync({ deletedAt: null })).toBe(true)
  })

  it('returns true for soft-deleted items (so offline deletions propagate)', () => {
    expect(shouldQueueForSync({ deletedAt: Date.now() })).toBe(true)
  })
})
