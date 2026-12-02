import { describe, expect, it } from 'vite-plus/test'
import { ref } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import LayoutToggle from '../../app/components/view/LayoutToggle.vue'
import FlowEntry from '../../app/components/view/FlowEntry.vue'
import KanbanCard from '../../app/components/view/KanbanCard.vue'
import KanbanColumn from '../../app/components/view/KanbanColumn.vue'
import type { DocumentSummary } from '../../types/v6'

mockNuxtImport('useI18n', () => () => ({
  t: (key: string) => key,
  locale: ref('es-ES')
}))

function makeDocument(
  overrides: Partial<DocumentSummary> = {}
): DocumentSummary {
  return {
    id: 'doc-1',
    spaceId: 'space-1',
    title: 'Document',
    excerpt: 'A short excerpt',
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
    ...overrides
  }
}

const stubs = {
  NuxtTime: true,
  LabelChips: true,
  UIcon: { props: ['name'], template: '<i :data-icon="name" />' }
}

describe('ViewLayoutToggle', () => {
  it('reports the layout the user picks', async () => {
    const wrapper = await mountSuspended(LayoutToggle, {
      props: { modelValue: 'grid' },
      global: { stubs }
    })

    const buttons = wrapper.findAll('button')
    expect(buttons[0]?.attributes('aria-pressed')).toBe('true')

    await buttons[1]?.trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([['list']])
  })
})

describe('ViewFlowEntry', () => {
  it('shows the stored excerpt without clamping it', async () => {
    const excerpt = 'a'.repeat(1_000)
    const wrapper = await mountSuspended(FlowEntry, {
      props: { document: makeDocument({ excerpt }) },
      global: { stubs }
    })

    expect(wrapper.text()).toContain(excerpt)
    expect(wrapper.find('.line-clamp-4').exists()).toBe(false)
  })

  it('falls back to the untitled label and opens the Document', async () => {
    const wrapper = await mountSuspended(FlowEntry, {
      props: { document: makeDocument({ title: '' }) },
      global: { stubs }
    })

    expect(wrapper.find('h3').text()).toBe('untitled')

    await wrapper.find('article').trigger('click')

    expect(wrapper.emitted('open')).toHaveLength(1)
  })
})

describe('ViewKanbanCard', () => {
  it('renders the task metadata', async () => {
    const wrapper = await mountSuspended(KanbanCard, {
      props: {
        document: makeDocument({
          status: 'todo',
          priority: 'high',
          due: 1_000
        })
      },
      global: { stubs }
    })

    expect(wrapper.text()).toContain('priority.high')
    expect(wrapper.find('[data-icon="i-tabler-flag"]').exists()).toBe(true)
  })

  it('carries the Document id when a drag starts', async () => {
    const data = new Map<string, string>()
    const wrapper = await mountSuspended(KanbanCard, {
      props: { document: makeDocument() },
      global: { stubs }
    })

    await wrapper.find('[draggable="true"]').trigger('dragstart', {
      dataTransfer: {
        effectAllowed: '',
        setData: (key: string, value: string) => data.set(key, value)
      }
    })

    expect(data.get('text/plain')).toBe('doc-1')
  })
})

describe('ViewKanbanColumn', () => {
  it('reports the drop target status with the dragged Document', async () => {
    const wrapper = await mountSuspended(KanbanColumn, {
      props: {
        status: 'doing',
        title: 'Doing',
        documents: [makeDocument({ status: 'doing' })]
      },
      global: { stubs }
    })

    await wrapper.find('section').trigger('drop', {
      dataTransfer: { getData: () => 'doc-1' }
    })

    expect(wrapper.emitted('drop')).toEqual([['doc-1', 'doing']])
  })
})
