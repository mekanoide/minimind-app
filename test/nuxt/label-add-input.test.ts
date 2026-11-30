import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import type { Label } from '../../types/v6'

const { state, mockDb } = vi.hoisted(() => {
  const state = { labels: new Map<string, Label>(), readOnly: false }
  const mockDb = {
    space_labels: {
      where: vi.fn(() => ({
        equals: vi.fn(() => ({
          toArray: vi.fn(async () => [...state.labels.values()])
        }))
      })),
      put: vi.fn(async (label: Label) => {
        state.labels.set(label.id, label)
        return label.id
      })
    }
  }
  return { state, mockDb }
})

vi.mock('../../app/services/db', () => ({ db: mockDb }))

vi.mock('../../app/services/dbLiveQuery', () => ({
  dbLiveQuery: () => ({ subscribe: () => ({ unsubscribe: () => {} }) })
}))

vi.mock('../../app/stores/spaces', () => ({
  useSpacesStore: () => ({
    currentSpace: { id: 'space-1' },
    get isCurrentSpaceReadOnly() {
      return state.readOnly
    }
  })
}))

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))

import LabelAddInput from '../../app/components/label/AddInput.vue'

beforeEach(() => {
  setActivePinia(createPinia())
  state.labels.clear()
  state.readOnly = false
  vi.clearAllMocks()
})

function mountInput(props: { disabled?: boolean; autofocus?: boolean } = {}) {
  return mountSuspended(LabelAddInput, { props })
}

describe('LabelAddInput', () => {
  it('creates the label on Enter and reports it', async () => {
    const wrapper = await mountInput()
    const input = wrapper.find('input')

    await input.setValue('  Work  ')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(mockDb.space_labels.put).toHaveBeenCalledTimes(1)
    expect([...state.labels.values()].map((label) => label.name)).toEqual(['work'])
    expect(wrapper.emitted('created')?.[0]?.[0]).toMatchObject({ name: 'work' })
    // Ready for another one without remounting the row.
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')

    wrapper.unmount()
  })

  it('treats an empty name as a dismissal', async () => {
    const wrapper = await mountInput()
    const input = wrapper.find('input')

    await input.setValue('   ')
    await input.trigger('keydown', { key: 'Enter' })

    expect(mockDb.space_labels.put).not.toHaveBeenCalled()
    expect(wrapper.emitted('created')).toBeUndefined()
    expect(wrapper.emitted('cancel')).toHaveLength(1)

    wrapper.unmount()
  })

  it('dismisses on Escape and drops the typed name', async () => {
    const wrapper = await mountInput()
    const input = wrapper.find('input')

    await input.setValue('Discarded')
    await input.trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(mockDb.space_labels.put).not.toHaveBeenCalled()
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')

    wrapper.unmount()
  })

  it('does not create labels in a read-only Space', async () => {
    state.readOnly = true
    const wrapper = await mountInput({ disabled: true })
    const input = wrapper.find('input')

    expect(input.attributes('disabled')).toBeDefined()
    await input.setValue('Work')
    await input.trigger('keydown', { key: 'Enter' })

    expect(mockDb.space_labels.put).not.toHaveBeenCalled()
    expect(wrapper.emitted('created')).toBeUndefined()

    wrapper.unmount()
  })
})
