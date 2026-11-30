import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import type { Space } from '../../types/v6'

const { addNewSpace } = vi.hoisted(() => ({ addNewSpace: vi.fn() }))

vi.mock('../../app/stores/spaces', () => ({
  useSpacesStore: () => ({
    getNextAvailableColor: () => '03',
    addNewSpace
  })
}))

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))

import SpaceAddInput from '../../app/components/space/AddInput.vue'

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

function mountInput() {
  return mountSuspended(SpaceAddInput)
}

function colorSwatch(wrapper: Awaited<ReturnType<typeof mountInput>>, color: string) {
  return wrapper
    .findAll('button')
    .find((button) => button.attributes('style')?.includes(`--color-context-${color}`))
}

describe('SpaceAddInput', () => {
  it('creates the Space with the chosen colour on Enter', async () => {
    const space = { id: 'space-1', name: 'Work', color: '05' } as Space
    addNewSpace.mockResolvedValue(space)

    const wrapper = await mountInput()
    await wrapper.find('input').setValue('  Work  ')
    await colorSwatch(wrapper, '05')!.trigger('click')
    await wrapper.find('button[aria-label="confirm"]').trigger('click')
    await flushPromises()

    expect(addNewSpace).toHaveBeenCalledWith('Work', '05')
    expect(wrapper.emitted('created')?.[0]?.[0]).toEqual(space)
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')

    wrapper.unmount()
  })

  it('preselects the next free colour', async () => {
    const wrapper = await mountInput()

    expect(colorSwatch(wrapper, '03')!.attributes('aria-pressed')).toBe('true')
    expect(colorSwatch(wrapper, '01')!.attributes('aria-pressed')).toBe('false')

    wrapper.unmount()
  })

  it('treats an empty name as a dismissal', async () => {
    const wrapper = await mountInput()

    await wrapper.find('input').setValue('   ')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })

    expect(addNewSpace).not.toHaveBeenCalled()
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
    expect(addNewSpace).not.toHaveBeenCalled()
    expect((input.element as HTMLInputElement).value).toBe('')

    wrapper.unmount()
  })
})
