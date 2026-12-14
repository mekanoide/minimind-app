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
  it('creates a Document from the capture, mapping the body field', async () => {
    const { handleSave } = useDocumentDraftComposer()

    handleSave({
      title: '',
      content: 'Comprar pan',
      labels: [],
      status: null,
      priority: null,
      due: null
    })

    await vi.waitFor(() => expect(documents.createDocument).toHaveBeenCalled())
    expect(documents.createDocument).toHaveBeenCalledWith({
      title: '',
      body: 'Comprar pan',
      labels: [],
      status: null,
      priority: null,
      due: null
    })
  })

  it('keeps the chosen status on later saves', async () => {
    const { handleSave } = useDocumentDraftComposer()
    useComposerDraftStore().setNoteId('doc-1')

    handleSave({
      title: '',
      content: 'Comprar pan',
      labels: [],
      status: 'doing',
      priority: 'high',
      due: 1_000
    })

    await vi.waitFor(() => expect(documents.updateDocument).toHaveBeenCalled())
    expect(documents.updateDocument).toHaveBeenCalledWith('doc-1', {
      title: '',
      body: 'Comprar pan',
      labels: [],
      status: 'doing',
      priority: 'high',
      due: 1_000
    })
  })

  it('opens the captured Document in its unified page', async () => {
    const { handleExpand } = useDocumentDraftComposer()

    handleExpand({
      title: '',
      content: 'Comprar pan',
      labels: [],
      status: null,
      priority: null,
      due: null
    })

    await vi.waitFor(() => expect(navigation.to).toHaveBeenCalled())
    expect(navigation.to).toHaveBeenCalledWith('/d/doc-1')
    expect(useComposerDraftStore().noteId).toBeNull()
  })
})
