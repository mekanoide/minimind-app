import { describe, expect, it } from 'vite-plus/test'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import UiTypedNameDialog from '../../app/components/ui/TypedNameDialog.vue'
import SpaceDeleteDialog from '../../app/components/space/DeleteDialog.vue'
import ShareDeleteSpaceDialog from '../../app/components/share/DeleteSpaceDialog.vue'

mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key
}))

const dialogStub = {
  props: ['modelValue'],
  template: '<div v-if="modelValue"><slot /></div>'
}

function buttons(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
  return wrapper.findAll('button')
}

function confirmButton(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
  return buttons(wrapper).at(-1)!
}

describe('UiTypedNameDialog', () => {
  it('enables confirmation only with the exact name and emits confirm once', async () => {
    const wrapper = await mountSuspended(UiTypedNameDialog, {
      props: {
        modelValue: true,
        title: 'Delete Space',
        label: 'Type the name',
        requiredName: 'Work',
        confirmLabel: 'Delete'
      },
      global: { stubs: { UiDialog: dialogStub } }
    })
    await flushPromises()

    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.find('input').setValue('Work')
    expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()

    await confirmButton(wrapper).trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
    wrapper.unmount()
  })

  it('does not confirm from Enter unless enabled', async () => {
    const wrapper = await mountSuspended(UiTypedNameDialog, {
      props: {
        modelValue: true,
        title: 'Delete',
        label: 'Type',
        requiredName: 'Work',
        confirmLabel: 'Delete'
      },
      global: { stubs: { UiDialog: dialogStub } }
    })
    await flushPromises()
    await wrapper.find('input').setValue('Work')
    await wrapper.find('input').trigger('keydown.enter')
    expect(wrapper.emitted('confirm')).toBeUndefined()

    await wrapper.setProps({ confirmOnEnter: true })
    await wrapper.find('input').trigger('keydown.enter')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('Space delete wrappers', () => {
  it('SpaceDeleteDialog confirms from Enter with the space name', async () => {
    const wrapper = await mountSuspended(SpaceDeleteDialog, {
      props: { spaceName: 'Work', modelValue: true },
      global: { stubs: { UiDialog: dialogStub } }
    })
    await flushPromises()
    await wrapper.find('input').setValue('Work')
    await wrapper.find('input').trigger('keydown.enter')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    wrapper.unmount()
  })

  it('ShareDeleteSpaceDialog disables confirmation while offline', async () => {
    const wrapper = await mountSuspended(ShareDeleteSpaceDialog, {
      props: { spaceName: 'Work', memberCount: 2, offline: true, modelValue: true },
      global: { stubs: { UiDialog: dialogStub } }
    })
    await flushPromises()
    await wrapper.find('input').setValue('Work')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})
