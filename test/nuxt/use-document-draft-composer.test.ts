import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { createPinia, setActivePinia } from 'pinia'

const documents = vi.hoisted(() => ({
  createDocument: vi.fn(),
  updateDocument: vi.fn(),
  removeDocument: vi.fn()
}))

const navigation = vi.hoisted(() => ({ to: vi.fn() }))

vi.mock('../../app/stores/documents', () => ({
  useDocumentsStore: () => documents
}))

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))
mockNuxtImport('useToast', () => () => ({ add: vi.fn() }))
mockNuxtImport('navigateTo', () => navigation.to)

import { useDocumentDraftComposer } from '../../app/composables/useDocumentDraftComposer'
import { useComposerDraftStore } from '../../app/stores/composerDraft'

beforeEach(() => {
  setActivePinia(createPinia())
  documents.createDocument.mockReset().mockResolvedValue({ id: 'doc-1' })
  documents.updateDocument.mockReset().mockResolvedValue({ id: 'doc-1' })
  documents.removeDocument.mockReset().mockResolvedValue(true)
  navigation.to.mockReset()
})

describe('useDocumentDraftComposer', () => {
  it('creates a Document with the collection type and maps the body field', async () => {
    const { handleSave } = useDocumentDraftComposer('journal')

    handleSave({
      title: '',
      content: 'Comprar pan',
      labels: []
    })

    await vi.waitFor(() => expect(documents.createDocument).toHaveBeenCalled())
    expect(documents.createDocument).toHaveBeenCalledWith({
      type: 'journal',
      title: '',
      body: 'Comprar pan',
      labels: []
    })
  })

  it('clamps a journal draft body before writing it', async () => {
    const { handleSave } = useDocumentDraftComposer('journal')

    handleSave({
      title: '',
      content: 'a'.repeat(2000 + 10),
      labels: []
    })

    await vi.waitFor(() => expect(documents.createDocument).toHaveBeenCalled())
    expect(documents.createDocument).toHaveBeenCalledWith({
      type: 'journal',
      title: '',
      body: 'a'.repeat(2000),
      labels: []
    })
  })

  it('updates the same Document on later saves without changing its type', async () => {
    const { handleSave } = useDocumentDraftComposer('document')
    useComposerDraftStore().setNoteId('doc-1')

    handleSave({
      title: 'Compra',
      content: 'Comprar pan',
      labels: ['home']
    })

    await vi.waitFor(() => expect(documents.updateDocument).toHaveBeenCalled())
    expect(documents.updateDocument).toHaveBeenCalledWith('doc-1', {
      title: 'Compra',
      body: 'Comprar pan',
      labels: ['home']
    })
  })

  it('opens the captured Document in its unified page', async () => {
    const { handleExpand } = useDocumentDraftComposer('document')

    handleExpand({
      title: '',
      content: 'Comprar pan',
      labels: []
    })

    await vi.waitFor(() => expect(navigation.to).toHaveBeenCalled())
    expect(navigation.to).toHaveBeenCalledWith('/d/doc-1')
    expect(useComposerDraftStore().noteId).toBeNull()
  })
})
