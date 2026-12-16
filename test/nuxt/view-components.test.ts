import { describe, expect, it } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
import { CalendarDate } from '@internationalized/date'
import { ref } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import LayoutToggle from '../../app/components/view/LayoutToggle.vue'
import CalendarPicker from '../../app/components/view/CalendarPicker.vue'
import ViewHeader from '../../app/components/view/Header.vue'
import FeedEntry from '../../app/components/view/FeedEntry.vue'
import KanbanCard from '../../app/components/view/KanbanCard.vue'
import KanbanColumn from '../../app/components/view/KanbanColumn.vue'
import type { DocumentSummary } from '../../types/v6'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../../app/constants/journal'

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
    type: 'document',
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
  UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
  // The real Sortable needs a browser with layout; the column test drives the
  // same `update:modelValue` contract the drag emits.
  VueDraggable: {
    name: 'VueDraggable',
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<ul><slot /></ul>'
  }
}

describe('ViewHeader', () => {
  it('renders the capture passed as its default slot', async () => {
    setActivePinia(createPinia())
    const wrapper = await mountSuspended(ViewHeader, {
      route: '/documents',
      slots: { default: '<p data-capture>Capture field</p>' },
      global: { mocks: { $t: (key: string) => key } }
    })

    expect(wrapper.find('[data-capture]').text()).toBe('Capture field')
    wrapper.unmount()
  })
})

describe('ViewCalendarPicker', () => {
  it('highlights the trigger while a date filter is active', async () => {
    const wrapper = await mountSuspended(CalendarPicker, {
      props: { modelValue: [], availableDays: new Set() },
      global: { stubs }
    })

    expect(wrapper.find('button').attributes('aria-pressed')).toBe('false')

    await wrapper.setProps({
      modelValue: [new CalendarDate(2026, 12, 14)]
    })

    expect(wrapper.find('button').attributes('aria-pressed')).toBe('true')
  })
})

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

describe('ViewFeedEntry', () => {
  it('shows the stored excerpt without clamping it', async () => {
    const excerpt = 'a'.repeat(1_000)
    const wrapper = await mountSuspended(FeedEntry, {
      props: { document: makeDocument({ excerpt }) },
      global: { stubs }
    })

    expect(wrapper.text()).toContain(excerpt)
    expect(wrapper.find('.line-clamp-4').exists()).toBe(false)
  })

  it('never renders more than the journal content limit', async () => {
    const tail = 'TAIL-AFTER-THE-LIMIT'
    const excerpt = `${'a'.repeat(JOURNAL_ENTRY_MAX_LENGTH)}${tail}`
    const wrapper = await mountSuspended(FeedEntry, {
      props: { document: makeDocument({ type: 'journal', excerpt }) },
      global: { stubs }
    })

    expect(wrapper.text()).toContain('a'.repeat(JOURNAL_ENTRY_MAX_LENGTH))
    expect(wrapper.text()).not.toContain(tail)

    wrapper.unmount()
  })

  it('shows only the content when there is no title and opens the Document', async () => {
    const wrapper = await mountSuspended(FeedEntry, {
      props: { document: makeDocument({ title: '' }) },
      global: { stubs }
    })

    expect(wrapper.text()).not.toContain('untitled')
    expect(wrapper.find('h3').exists()).toBe(false)
    expect(wrapper.text()).toContain('A short excerpt')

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
    expect(wrapper.find('[data-icon="i-iconoven-flag"]').exists()).toBe(true)
  })

  it('never renders the untitled placeholder', async () => {
    const wrapper = await mountSuspended(KanbanCard, {
      props: {
        document: makeDocument({ title: '', excerpt: 'A short excerpt' })
      },
      global: { stubs }
    })

    expect(wrapper.text()).not.toContain('untitled')
    expect(wrapper.find('h3').exists()).toBe(false)
    expect(wrapper.text()).toContain('A short excerpt')
  })

  it('opens the Document when the whole card is clicked', async () => {
    const wrapper = await mountSuspended(KanbanCard, {
      props: { document: makeDocument() },
      global: { stubs }
    })

    expect(wrapper.find('h3 button').exists()).toBe(false)

    await wrapper.find('article').trigger('click')

    expect(wrapper.emitted('open')).toHaveLength(1)
  })

  it('spends its three lines on the title and the excerpt', async () => {
    const wrapper = await mountSuspended(KanbanCard, {
      props: { document: makeDocument() },
      global: { stubs }
    })

    expect(wrapper.find('h3').classes()).toContain('line-clamp-1')
    expect(wrapper.find('.markdown-preview').classes()).toContain('line-clamp-2')
  })

  it('gives a three-line card to whichever field stands alone', async () => {
    const titleOnly = await mountSuspended(KanbanCard, {
      props: { document: makeDocument({ excerpt: '' }) },
      global: { stubs }
    })
    const excerptOnly = await mountSuspended(KanbanCard, {
      props: { document: makeDocument({ title: '' }) },
      global: { stubs }
    })

    expect(titleOnly.find('h3').classes()).toContain('line-clamp-3')
    expect(excerptOnly.find('.markdown-preview').classes()).toContain('line-clamp-3')
  })
})

describe('ViewKanbanColumn', () => {
  it('creates a titled Document in its own column and stays open', async () => {
    const wrapper = await mountSuspended(KanbanColumn, {
      props: {
        status: 'doing',
        title: 'Doing',
        documents: []
      },
      global: { stubs }
    })

    expect(wrapper.find('h2').text()).toBe('Doing')

    const addButton = wrapper.find('button[aria-label="views.add_document"]')
    expect(wrapper.find('header').find('button').attributes('aria-label')).toBe(
      'views.add_document'
    )
    await addButton.trigger('click')

    const input = wrapper.find('input')
    await input.setValue('Write the note')
    await input.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('create')).toEqual([['doing', 'Write the note']])
    expect((input.element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('input').exists()).toBe(true)
  })

  it('hides the capture when focus leaves the form', async () => {
    const wrapper = await mountSuspended(KanbanColumn, {
      props: {
        status: 'doing',
        title: 'Doing',
        documents: []
      },
      global: { stubs }
    })

    await wrapper.find('button[aria-label="views.add_document"]').trigger('click')
    expect(wrapper.find('button[aria-label="cancel"]').exists()).toBe(false)
    const input = wrapper.find('input')
    await input.setValue('Half-written task')
    await input.trigger('focusout', { relatedTarget: null })

    expect(wrapper.find('input').exists()).toBe(false)

    await wrapper.find('button[aria-label="views.add_document"]').trigger('click')
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')
  })

  it('hides the column capture in a read-only Space', async () => {
    const wrapper = await mountSuspended(KanbanColumn, {
      props: {
        status: 'doing',
        title: 'Doing',
        documents: [],
        readonly: true
      },
      global: { stubs }
    })

    expect(
      wrapper.find('button[aria-label="views.add_document"]').exists()
    ).toBe(false)
  })

  it('reports the dropped order for its own column', async () => {
    const wrapper = await mountSuspended(KanbanColumn, {
      props: {
        status: 'doing',
        title: 'Doing',
        documents: [
          makeDocument({ id: 'doc-1', status: 'doing' }),
          makeDocument({ id: 'doc-2', status: 'doing' })
        ]
      },
      global: { stubs }
    })

    await wrapper.findComponent({ name: 'VueDraggable' }).vm.$emit(
      'update:modelValue',
      [
        makeDocument({ id: 'doc-2', status: 'doing' }),
        makeDocument({ id: 'doc-1', status: 'doing' })
      ]
    )

    expect(wrapper.emitted('reorder')).toEqual([[ 'doing', ['doc-2', 'doc-1'] ]])
  })
})
