import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { createPinia, setActivePinia } from 'pinia'

/**
 * The stored note is what matters here, not the store implementation: these
 * cases assert the title the composer hands over, so the store is replaced.
 */
const notes = vi.hoisted(() => ({
  createNote: vi.fn(),
  updateNote: vi.fn(),
  removeNote: vi.fn()
}))

vi.mock('../../app/stores/notes', () => ({
  useNotesStore: () => notes
}))

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))
mockNuxtImport('useToast', () => () => ({ add: vi.fn() }))
mockNuxtImport('navigateTo', () => vi.fn())

import { useNoteDraftComposer } from '../../app/composables/useNoteDraftComposer'
import { useComposerDraftStore } from '../../app/stores/composerDraft'

beforeEach(() => {
  setActivePinia(createPinia())
  notes.createNote.mockReset().mockImplementation((input) =>
    Promise.resolve({ id: 'note-1', ...input })
  )
  notes.updateNote.mockReset().mockResolvedValue(undefined)
  notes.removeNote.mockReset().mockResolvedValue(undefined)
})

describe('useNoteDraftComposer', () => {
  it('creates an untitled note when the capture has no title', async () => {
    const { handleSave } = useNoteDraftComposer()

    handleSave({ title: '', content: 'Comprar pan', labels: [] })

    await vi.waitFor(() => expect(notes.createNote).toHaveBeenCalled())
    expect(notes.createNote).toHaveBeenCalledWith({
      title: '',
      content: 'Comprar pan',
      labels: []
    })
  })

  it('keeps an unnamed note unnamed when updating it', async () => {
    useComposerDraftStore().setNoteId('note-1')
    const { handleSave } = useNoteDraftComposer()

    handleSave({ title: '', content: 'Comprar pan', labels: [] })

    await vi.waitFor(() => expect(notes.updateNote).toHaveBeenCalled())
    expect(notes.updateNote).toHaveBeenCalledWith({
      id: 'note-1',
      title: '',
      content: 'Comprar pan',
      labels: []
    })
  })

  it('keeps the title the user wrote', async () => {
    const { handleSave } = useNoteDraftComposer()

    handleSave({ title: 'Lista de la compra', content: '', labels: [] })

    await vi.waitFor(() => expect(notes.createNote).toHaveBeenCalled())
    expect(notes.createNote).toHaveBeenCalledWith({
      title: 'Lista de la compra',
      content: '',
      labels: []
    })
  })
})
