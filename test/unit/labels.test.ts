import { describe, it, expect, beforeEach } from 'vite-plus/test'
import 'fake-indexeddb/auto'
import { db } from '../../app/services/db'

// Helper to create a label in the database
function createLabel(overrides: Partial<{
  id: string
  name: string
  contextId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}> = {}) {
  return {
    id: crypto.randomUUID(),
    name: 'test-label',
    contextId: 'ctx-1',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

// Helper to create a note in the database
function createNote(overrides: Partial<{
  id: string
  title: string
  content: string
  preview: string
  favourite: boolean
  labels: string[]
  contextId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}> = {}) {
  return {
    id: crypto.randomUUID(),
    title: 'Test note',
    content: '',
    preview: '',
    favourite: false,
    labels: [],
    contextId: 'ctx-1',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

// Pure function extracted from index pages for testing
function filterByLabels<T extends { labels: string[] }>(
  items: T[],
  selectedLabels: string[]
): T[] {
  if (selectedLabels.length === 0) return items
  return items.filter((item) =>
    item.labels.some((id) => selectedLabels.includes(id))
  )
}

// Pure function: merge labels (used in bulk selection)
function mergeLabels(existing: string[], toAdd: string[]): string[] {
  return [...new Set([...existing, ...toAdd])]
}

// Pure function: deduplication check (from labels store)
function findExistingLabel(
  labels: { name: string }[],
  name: string
): { name: string } | undefined {
  const normalizedName = name.trim().toLowerCase()
  return labels.find(
    (label) => label.name.toLowerCase() === normalizedName
  )
}

describe('Labels', () => {
  beforeEach(async () => {
    await db.labels.clear()
    await db.notes.clear()
    await db.tasks.clear()
    await db.lists.clear()
  })

  describe('database CRUD', () => {
    it('creates a label in the database', async () => {
      const label = createLabel({ name: 'Work' })
      await db.labels.add(label)

      const stored = await db.labels.get(label.id)
      expect(stored).toBeDefined()
      expect(stored?.name).toBe('Work')
    })

    it('retrieves labels by context slot', async () => {
      await db.labels.add(createLabel({ name: 'Work', contextId: 'ctx-1' }))
      await db.labels.add(createLabel({ name: 'Personal', contextId: 'ctx-1' }))
      await db.labels.add(createLabel({ name: 'Other', contextId: 'ctx-2' }))

      const context1Labels = await db.labels
        .where('contextId')
        .equals('ctx-1')
        .and((item) => !item.deletedAt)
        .toArray()

      expect(context1Labels).toHaveLength(2)
      expect(context1Labels.map((l) => l.name)).toContain('Work')
      expect(context1Labels.map((l) => l.name)).toContain('Personal')
    })

    it('excludes soft-deleted labels from context query', async () => {
      await db.labels.add(createLabel({ name: 'Active', contextId: 'ctx-1' }))
      await db.labels.add(createLabel({ name: 'Deleted', contextId: 'ctx-1', deletedAt: Date.now() }))

      const labels = await db.labels
        .where('contextId')
        .equals('ctx-1')
        .and((item) => !item.deletedAt)
        .toArray()

      expect(labels).toHaveLength(1)
      expect(labels[0]?.name).toBe('Active')
    })

    it('deletes a label from the database', async () => {
      const label = createLabel({ name: 'ToDelete' })
      await db.labels.add(label)

      await db.labels.delete(label.id)

      const stored = await db.labels.get(label.id)
      expect(stored).toBeUndefined()
    })

    it('updates a label in the database', async () => {
      const label = createLabel({ name: 'Old Name' })
      await db.labels.add(label)

      await db.labels.update(label.id, { name: 'New Name', updatedAt: Date.now() })

      const stored = await db.labels.get(label.id)
      expect(stored?.name).toBe('New Name')
    })
  })

  describe('label-content association', () => {
    it('stores label IDs in a note', async () => {
      const labelId1 = crypto.randomUUID()
      const labelId2 = crypto.randomUUID()
      const note = createNote({ labels: [labelId1, labelId2] })
      await db.notes.add(note)

      const stored = await db.notes.get(note.id)
      expect(stored?.labels).toEqual([labelId1, labelId2])
    })

    it('updates labels on a note', async () => {
      const note = createNote({ labels: ['label-1'] })
      await db.notes.add(note)

      await db.notes.update(note.id, { labels: ['label-1', 'label-2'] })

      const stored = await db.notes.get(note.id)
      expect(stored?.labels).toEqual(['label-1', 'label-2'])
    })

    it('removes all labels from a note', async () => {
      const note = createNote({ labels: ['label-1', 'label-2'] })
      await db.notes.add(note)

      await db.notes.update(note.id, { labels: [] })

      const stored = await db.notes.get(note.id)
      expect(stored?.labels).toEqual([])
    })

    it('stores label IDs in a task', async () => {
      const task = {
        id: crypto.randomUUID(),
        title: 'Test task',
        description: '',
        priority: null,
        completed: false,
        labels: ['label-1'],
        position: 0,
        contextId: 'ctx-1',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        deletedAt: null,
        syncedAt: null
      }
      await db.tasks.add(task)

      const stored = await db.tasks.get(task.id)
      expect(stored?.labels).toEqual(['label-1'])
    })
  })

  describe('deduplication', () => {
    it('finds existing label by exact name', () => {
      const labels = [{ name: 'Work' }, { name: 'Personal' }]
      const result = findExistingLabel(labels, 'Work')
      expect(result).toEqual({ name: 'Work' })
    })

    it('finds existing label case-insensitively', () => {
      const labels = [{ name: 'Work' }, { name: 'Personal' }]
      const result = findExistingLabel(labels, 'work')
      expect(result).toEqual({ name: 'Work' })
    })

    it('finds existing label with leading/trailing spaces', () => {
      const labels = [{ name: 'Work' }]
      const result = findExistingLabel(labels, '  Work  ')
      expect(result).toEqual({ name: 'Work' })
    })

    it('returns undefined when label does not exist', () => {
      const labels = [{ name: 'Work' }]
      const result = findExistingLabel(labels, 'Personal')
      expect(result).toBeUndefined()
    })

    it('returns undefined for empty labels list', () => {
      const result = findExistingLabel([], 'Work')
      expect(result).toBeUndefined()
    })
  })

  describe('filterByLabels', () => {
    it('returns all items when no labels selected', () => {
      const items = [
        { id: '1', labels: ['a'] },
        { id: '2', labels: ['b'] },
        { id: '3', labels: [] }
      ]
      const result = filterByLabels(items, [])
      expect(result).toHaveLength(3)
    })

    it('filters items that have at least one matching label', () => {
      const items = [
        { id: '1', labels: ['a', 'b'] },
        { id: '2', labels: ['b', 'c'] },
        { id: '3', labels: ['d'] }
      ]
      const result = filterByLabels(items, ['a'])
      expect(result).toHaveLength(1)
      expect(result[0]?.id).toBe('1')
    })

    it('uses OR logic - matches any selected label', () => {
      const items = [
        { id: '1', labels: ['a'] },
        { id: '2', labels: ['b'] },
        { id: '3', labels: ['c'] }
      ]
      const result = filterByLabels(items, ['a', 'b'])
      expect(result).toHaveLength(2)
      expect(result.map((i) => i.id)).toEqual(['1', '2'])
    })

    it('excludes items with no labels', () => {
      const items = [
        { id: '1', labels: ['a'] },
        { id: '2', labels: [] }
      ]
      const result = filterByLabels(items, ['a'])
      expect(result).toHaveLength(1)
      expect(result[0]?.id).toBe('1')
    })

    it('returns empty array when no items match', () => {
      const items = [
        { id: '1', labels: ['a'] },
        { id: '2', labels: ['b'] }
      ]
      const result = filterByLabels(items, ['x'])
      expect(result).toHaveLength(0)
    })

    it('handles items with multiple matching labels', () => {
      const items = [
        { id: '1', labels: ['a', 'b', 'c'] }
      ]
      const result = filterByLabels(items, ['a', 'c'])
      expect(result).toHaveLength(1)
    })
  })

  describe('mergeLabels (bulk selection)', () => {
    it('merges without duplicates', () => {
      const result = mergeLabels(['a', 'b'], ['b', 'c'])
      expect(result).toEqual(['a', 'b', 'c'])
    })

    it('adds new labels to empty existing', () => {
      const result = mergeLabels([], ['a', 'b'])
      expect(result).toEqual(['a', 'b'])
    })

    it('returns existing when adding empty', () => {
      const result = mergeLabels(['a', 'b'], [])
      expect(result).toEqual(['a', 'b'])
    })

    it('handles both empty', () => {
      const result = mergeLabels([], [])
      expect(result).toEqual([])
    })

    it('preserves all unique labels from both arrays', () => {
      const result = mergeLabels(['a', 'b', 'c'], ['c', 'd', 'e'])
      expect(result).toHaveLength(5)
      expect(result).toEqual(['a', 'b', 'c', 'd', 'e'])
    })

    it('handles identical arrays', () => {
      const result = mergeLabels(['a', 'b'], ['a', 'b'])
      expect(result).toEqual(['a', 'b'])
    })
  })

  describe('bulk label assignment on notes', () => {
    it('adds labels to multiple notes', async () => {
      const note1 = createNote({ labels: ['existing-1'] })
      const note2 = createNote({ labels: [] })
      const note3 = createNote({ labels: ['existing-1', 'existing-2'] })

      await db.notes.bulkAdd([note1, note2, note3])

      const labelsToAdd = ['new-label']

      // Simulate bulk label merge
      for (const note of [note1, note2, note3]) {
        const stored = await db.notes.get(note.id)
        if (stored) {
          const merged = mergeLabels(stored.labels, labelsToAdd)
          await db.notes.update(note.id, { labels: merged })
        }
      }

      const updated1 = await db.notes.get(note1.id)
      const updated2 = await db.notes.get(note2.id)
      const updated3 = await db.notes.get(note3.id)

      expect(updated1?.labels).toEqual(['existing-1', 'new-label'])
      expect(updated2?.labels).toEqual(['new-label'])
      expect(updated3?.labels).toEqual(['existing-1', 'existing-2', 'new-label'])
    })

    it('does not create duplicate labels when adding already-assigned label', async () => {
      const note = createNote({ labels: ['label-1', 'label-2'] })
      await db.notes.add(note)

      const stored = await db.notes.get(note.id)
      const merged = mergeLabels(stored!.labels, ['label-1', 'label-3'])
      await db.notes.update(note.id, { labels: merged })

      const updated = await db.notes.get(note.id)
      expect(updated?.labels).toEqual(['label-1', 'label-2', 'label-3'])
    })
  })
})
