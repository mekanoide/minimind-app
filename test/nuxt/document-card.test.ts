import { describe, expect, it } from 'vite-plus/test'
import { ref } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import DocumentCard from '../../app/components/document/Card.vue'
import type { DocumentSummary } from '../../types/v6'
import { DOCUMENT_EXCERPT_LENGTH } from '../../app/constants/journal'

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, locale: ref('es-ES') }))

function makeDocument(
  overrides: Partial<DocumentSummary> = {}
): DocumentSummary {
  return {
    id: 'doc-1',
    spaceId: 'space-1',
    type: 'document',
    title: '',
    excerpt: '',
    status: null,
    due: null,
    priority: false,
    position: null,
    favourite: false,
    labels: [],
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null,
    sourceTable: 'notes',
    ...overrides
  }
}

function mountCard(document: DocumentSummary) {
  return mountSuspended(DocumentCard, {
    props: { document },
    global: {
      stubs: {
        NuxtTime: true,
        LabelChips: true,
        UIcon: { props: ['name'], template: '<i :data-icon="name" />' }
      }
    }
  })
}

describe('DocumentCard', () => {
  it('hides the heading when the document has no title', async () => {
    const wrapper = await mountCard(makeDocument({ excerpt: 'Comprar pan' }))

    expect(wrapper.find('h3').exists()).toBe(false)
    expect(wrapper.text()).toContain('Comprar pan')
    // The card still needs a focusable control and an accessible name.
    expect(wrapper.find('button.sr-only').text()).toBe('untitled')

    wrapper.unmount()
  })

  it('shows the title when the document has one', async () => {
    const wrapper = await mountCard(
      makeDocument({ title: 'Lista de la compra', excerpt: 'Comprar pan' })
    )

    expect(wrapper.find('h3 button').text()).toBe('Lista de la compra')

    wrapper.unmount()
  })

  it('renders only the bounded excerpt, never the whole body', async () => {
    const tail = 'ESTE-TEXTO-NO-DEBE-LLEGAR-AL-DOM'
    const excerpt = 'a'.repeat(DOCUMENT_EXCERPT_LENGTH)
    const wrapper = await mountCard(
      makeDocument({
        excerpt,
        body: `${excerpt} ${tail}`
      } as unknown as DocumentSummary)
    )

    expect(wrapper.html()).toContain('a'.repeat(DOCUMENT_EXCERPT_LENGTH))
    expect(wrapper.html()).not.toContain(tail)

    wrapper.unmount()
  })

  it('offers keyboard controls to open the Document and its menu', async () => {
    const wrapper = await mountCard(
      makeDocument({ title: 'Lista de la compra', favourite: true })
    )

    expect(wrapper.find('button[aria-label="open_menu"]').exists()).toBe(true)

    await wrapper.find('h3 button').trigger('click')
    expect(wrapper.emitted('open')).toHaveLength(1)

    wrapper.unmount()
  })
})
