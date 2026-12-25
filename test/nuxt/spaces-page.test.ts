import { describe, expect, it, vi } from 'vite-plus/test'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'

const { state } = vi.hoisted(() => ({
  state: {
    space: {
      id: 'space-projects',
      name: 'Projects',
      color: '01',
      isDefault: true,
      position: 0,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    },
    otherSpace: {
      id: 'space-inbox',
      name: 'Inbox',
      color: '02',
      isDefault: false,
      position: 1,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    },
    removeSpace: vi.fn(),
    restoreSpace: vi.fn(),
    leaveSpace: vi.fn(),
    showUndoableDelete: vi.fn(),
    isSpaceShared: vi.fn(() => true)
  }
}))

vi.mock('../../app/stores/spaces', () => ({
  useSpacesStore: () => ({
    spaces: [state.space, state.otherSpace],
    spaceKind: () => 'owner',
    isSpaceShared: state.isSpaceShared,
    updateSpace: vi.fn(),
    deleteLocalCopy: vi.fn(),
    removeSpace: state.removeSpace,
    restoreSpace: state.restoreSpace
  })
}))

vi.mock('../../app/composables/useSpaceSharing', () => ({
  useSpaceSharing: () => ({ leaveSpace: state.leaveSpace })
}))

mockNuxtImport('useI18n', () => () => ({
  t: (key: string) => key
}))
mockNuxtImport('useConfirmation', () => () => ({
  openConfirmation: vi.fn().mockResolvedValue(true)
}))
mockNuxtImport('useUndoableDeleteToast', () => () => ({
  showUndoableDelete: state.showUndoableDelete
}))

import SpacesPage from '../../app/pages/spaces.vue'

const SpaceDeleteDialogStub = {
  name: 'SpaceDeleteDialog',
  props: ['spaceName', 'modelValue'],
  emits: ['confirm', 'update:modelValue'],
  template:
    '<button data-delete-dialog @click="$emit(\'confirm\')">{{ spaceName }}</button>'
}

const ShareDialogStub = {
  name: 'ShareDialog',
  props: ['space', 'modelValue'],
  template: '<div data-share-dialog />'
}

describe('SpacesPage delete', () => {
  it('deletes an owner Space locally without opening the sharing dialog', async () => {
    const wrapper = await mountSuspended(SpacesPage, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          SpaceDeleteDialog: SpaceDeleteDialogStub,
          ShareDialog: ShareDialogStub,
          UButton: {
            props: ['ariaLabel'],
            emits: ['click'],
            template:
              '<button :aria-label="ariaLabel" @click="$emit(\'click\')"><slot /></button>'
          },
          UIcon: true,
          UInput: true,
          UiPopover: { template: '<div><slot /><slot name="content" /></div>' }
        }
      }
    })
    await flushPromises()

    expect(wrapper.find('button[aria-label="share: Projects"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="share: Inbox"]').exists()).toBe(true)
    const deleteButton = wrapper.find('button[aria-label="contexts.delete: Projects"]')
    expect(wrapper.find('button[aria-label="contexts.delete: Inbox"]').exists()).toBe(true)
    await deleteButton.trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-share-dialog]').exists()).toBe(false)
    expect(wrapper.find('[data-delete-dialog]').text()).toContain('Projects')

    await wrapper.find('[data-delete-dialog]').trigger('click')
    await flushPromises()

    expect(state.removeSpace).toHaveBeenCalledWith(state.space.id)
    expect(state.showUndoableDelete).toHaveBeenCalled()
    expect(state.isSpaceShared).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
