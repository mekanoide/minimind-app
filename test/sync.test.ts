// tests/sync.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '../app/services/db'
import { ref } from 'vue'
import { useSync } from '../app/composables/useSync'

// Mock de Supabase
const mockSupabase = {
  from: vi.fn(() => mockSupabase),
  select: vi.fn(() => mockSupabase),
  insert: vi.fn(() => mockSupabase),
  update: vi.fn(() => mockSupabase),
  delete: vi.fn(() => mockSupabase),
  eq: vi.fn(() => mockSupabase),
  maybeSingle: vi.fn(),
  data: null,
  error: null
}

vi.mock('#imports', () => ({
  useSupabaseClient: () => mockSupabase,
  useSupabaseUser: () => ref({ id: 'test-user' })
}))

describe('useSync', () => {
  beforeEach(async () => {
    // Limpiar base de datos antes de cada test
    await db.notes.clear()
    await db.contexts.clear()
    await db.tasks.clear()
    await db.lists.clear()
    await db.labels.clear()
    await db.changes.clear()

    // Reset mocks
    vi.clearAllMocks()
  })

  describe('uploadItems', () => {
    it('sube item nuevo a Supabase', async () => {
      // Arrange
      const note = {
        id: 'note-1',
        contextSlot: 1,
        title: 'Test note',
        content: 'Content',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        deletedAt: null,
        syncedAt: null
      }
      await db.notes.add(note)

      mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null })
      mockSupabase.insert.mockResolvedValue({ error: null })

      // Act
      const { uploadItems } = useSync()
      const result = await uploadItems('notes', ['note-1'])

      // Assert
      expect(result.uploaded).toBe(1)
      expect(mockSupabase.insert).toHaveBeenCalled()
    })

    it('actualiza item en Supabase si local es más nuevo', async () => {
      // Arrange
      const now = Date.now()
      const note = {
        id: 'note-1',
        contextSlot: 1,
        title: 'Updated title',
        content: 'Content',
        createdAt: now - 10000,
        updatedAt: now,
        deletedAt: null,
        syncedAt: now - 5000
      }
      await db.notes.add(note)

      mockSupabase.maybeSingle.mockResolvedValue({
        data: { id: 'note-1', updated_at: new Date(now - 5000).toISOString() },
        error: null
      })
      mockSupabase.update.mockResolvedValue({ error: null })

      // Act
      const { uploadItems } = useSync()
      const result = await uploadItems('notes', ['note-1'])

      // Assert
      expect(result.uploaded).toBe(1)
      expect(mockSupabase.update).toHaveBeenCalled()
    })

    it('elimina item en Supabase si está borrado localmente', async () => {
      // Arrange
      const note = {
        id: 'note-1',
        contextSlot: 1,
        title: 'Deleted note',
        content: 'Content',
        createdAt: Date.now() - 10000,
        updatedAt: Date.now(),
        deletedAt: Date.now(),
        syncedAt: Date.now() - 5000
      }
      await db.notes.add(note)

      mockSupabase.maybeSingle.mockResolvedValue({
        data: { id: 'note-1' },
        error: null
      })
      mockSupabase.delete.mockResolvedValue({ error: null })

      // Act
      const { uploadItems } = useSync()
      const result = await uploadItems('notes', ['note-1'])

      // Assert
      expect(result.uploaded).toBe(1)
      expect(mockSupabase.delete).toHaveBeenCalled()
    })
  })

  describe('downloadItems', () => {
    it('descarga items nuevos de Supabase', async () => {
      // Arrange
      mockSupabase.select.mockResolvedValue({
        data: [
          {
            id: 'remote-note-1',
            context_slot: 1,
            title: 'Remote note',
            content: 'Content',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }
        ],
        error: null
      })

      // Act
      const { downloadItems } = useSync()
      const result = await downloadItems('notes')

      // Assert
      expect(result.downloaded).toBe(1)
      const localNote = await db.notes.get('remote-note-1')
      expect(localNote).toBeDefined()
      expect(localNote?.title).toBe('Remote note')
    })

    it('actualiza item local si remoto es más nuevo', async () => {
      // Arrange
      const oldTime = Date.now() - 10000
      const newTime = Date.now()

      await db.notes.add({
        id: 'note-1',
        contextSlot: 1,
        title: 'Old title',
        content: 'Content',
        createdAt: oldTime,
        updatedAt: oldTime,
        deletedAt: null,
        syncedAt: oldTime
      })

      mockSupabase.select.mockResolvedValue({
        data: [
          {
            id: 'note-1',
            context_slot: 1,
            title: 'New title',
            content: 'Content',
            created_at: new Date(oldTime).toISOString(),
            updated_at: new Date(newTime).toISOString()
          }
        ],
        error: null
      })

      // Act
      const { downloadItems } = useSync()
      const result = await downloadItems('notes')

      // Assert
      expect(result.updated).toBe(1)
      const localNote = await db.notes.get('note-1')
      expect(localNote?.title).toBe('New title')
    })

    it('borra item local si no existe en remoto y estaba sincronizado', async () => {
      // Arrange
      await db.notes.add({
        id: 'note-1',
        contextSlot: 1,
        title: 'To be deleted',
        content: 'Content',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        deletedAt: null,
        syncedAt: Date.now() // Estaba sincronizado
      })

      mockSupabase.select.mockResolvedValue({
        data: [], // No hay nada en remoto
        error: null
      })

      // Act
      const { downloadItems } = useSync()
      const result = await downloadItems('notes')

      // Assert
      expect(result.deleted).toBe(1)
      const localNote = await db.notes.get('note-1')
      expect(localNote).toBeUndefined()
    })

    it('NO borra item local si nunca fue sincronizado', async () => {
      // Arrange
      await db.notes.add({
        id: 'note-1',
        contextSlot: 1,
        title: 'New local note',
        content: 'Content',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        deletedAt: null,
        syncedAt: null // Nunca sincronizado
      })

      mockSupabase.select.mockResolvedValue({
        data: [],
        error: null
      })

      // Act
      const { downloadItems } = useSync()
      const result = await downloadItems('notes')

      // Assert
      expect(result.deleted).toBe(0)
      const localNote = await db.notes.get('note-1')
      expect(localNote).toBeDefined()
    })
  })

  describe('downloadContexts', () => {
    it('descarga contexto nuevo por slot', async () => {
      // Arrange
      mockSupabase.select.mockResolvedValue({
        data: [
          {
            id: 'ctx-1',
            slot: 3,
            name: 'Remote context',
            color: 'blue',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }
        ],
        error: null
      })

      // Act
      const { downloadContexts } = useSync()
      const result = await downloadContexts()

      // Assert
      expect(result.downloaded).toBe(1)
      const localCtx = await db.contexts.where('slot').equals(3).first()
      expect(localCtx?.name).toBe('Remote context')
    })

    it('actualiza contexto existente en mismo slot si remoto es más nuevo', async () => {
      // Arrange
      const oldTime = Date.now() - 10000
      const newTime = Date.now()

      await db.contexts.add({
        id: 'local-ctx',
        slot: 1,
        name: 'Old name',
        color: 'red',
        createdAt: oldTime,
        updatedAt: oldTime,
        deletedAt: null,
        syncedAt: oldTime
      })

      mockSupabase.select.mockResolvedValue({
        data: [
          {
            id: 'remote-ctx',
            slot: 1,
            name: 'New name',
            color: 'blue',
            created_at: new Date(oldTime).toISOString(),
            updated_at: new Date(newTime).toISOString()
          }
        ],
        error: null
      })

      // Act
      const { downloadContexts } = useSync()
      const result = await downloadContexts()

      // Assert
      expect(result.updated).toBe(1)
      const localCtx = await db.contexts.where('slot').equals(1).first()
      expect(localCtx?.name).toBe('New name')
      expect(localCtx?.id).toBe('local-ctx') // Mantiene ID local
    })
  })
})
