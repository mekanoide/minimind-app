import { describe, expect, it } from 'vite-plus/test'
import { ref } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import DocumentCard from '../../app/components/DocumentCard.vue'
import type { ProjectedDocument } from '../../app/services/document-projection'

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, locale: ref('es-ES') }))

function makeDocument(
  overrides: Partial<ProjectedDocument> = {}
): ProjectedDocument {
  return {
    id: 'doc-1',
    spaceId: 'space-1',
    title: '',
    body: '',
    status: null,
    due: null,
    priority: null,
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

function mountCard(document: ProjectedDocument) {
  return mountSuspended(DocumentCard, {
    props: { document },
    global: { stubs: { NuxtTime: true, LabelList: true } }
  })
}

describe('DocumentCard', () => {
  it('hides the heading when the document has no title', async () => {
    const wrapper = await mountCard(makeDocument({ body: 'Comprar pan' }))

    expect(wrapper.find('h3').exists()).toBe(false)
    expect(wrapper.text()).toContain('Comprar pan')
    // The card still needs an accessible name.
    expect(wrapper.find('[role="button"]').attributes('aria-label')).toBe(
      'untitled'
    )

    wrapper.unmount()
  })

  it('shows the title when the document has one', async () => {
    const wrapper = await mountCard(
      makeDocument({ title: 'Lista de la compra', body: 'Comprar pan' })
    )

    expect(wrapper.find('h3').text()).toBe('Lista de la compra')
    expect(wrapper.find('[role="button"]').attributes('aria-label')).toBe(
      'Lista de la compra'
    )

    wrapper.unmount()
  })
})
