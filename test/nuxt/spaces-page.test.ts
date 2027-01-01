import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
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
    isSpaceShared: vi.fn(() => true),
    memberCounts: {} as Record<string, number>,
    memberCountFor: vi.fn((id: string) => state.memberCounts[id] ?? null)
  }
}))

vi.mock('../../app/stores/spaces', () => ({
  useSpacesStore: () => ({
    spaces: [state.space, state.otherSpace],
    spaceKind: () => 'owner',
    isSpaceShared: state.isSpaceShared,
    memberCountFor: state.memberCountFor,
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

beforeEach(() => {
  state.memberCounts = {}
  state.removeSpace.mockClear()
  state.showUndoableDelete.mockClear()
  state.isSpaceShared.mockClear()
})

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
          UIcon: {
            props: ['name'],
            template: '<i :data-icon="name" />'
          },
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

  it('shows the member count with a single-user icon for shared Spaces', async () => {
    state.memberCounts = { 'space-projects': 2 }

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
          UIcon: {
            props: ['name'],
            template: '<i :data-icon="name" />'
          },
          UInput: true,
          UiPopover: { template: '<div><slot /><slot name="content" /></div>' }
        }
      }
    })
    await flushPromises()

    expect(
      wrapper.findAll('span').some((span) => span.text() === '2')
    ).toBe(true)
    expect(wrapper.find('.sr-only').text()).toBe('spaces.badge.members')
    expect(wrapper.find('[data-icon="i-iconoven-user"]').exists()).toBe(true)
    expect(wrapper.find('[data-icon="i-iconoven-users"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('hides the member count for private Spaces', async () => {
    state.memberCounts = { 'space-projects': 1 }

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
          UIcon: {
            props: ['name'],
            template: '<i :data-icon="name" />'
          },
          UInput: true,
          UiPopover: { template: '<div><slot /><slot name="content" /></div>' }
        }
      }
    })
    await flushPromises()

    expect(
      wrapper.findAll('span').some((span) => span.text() === '1')
    ).toBe(false)
    expect(wrapper.find('.sr-only').exists()).toBe(false)
    wrapper.unmount()
  })
})
