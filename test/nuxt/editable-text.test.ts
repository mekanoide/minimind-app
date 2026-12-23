import { describe, expect, it } from 'vite-plus/test'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import UiEditableText from '../../app/components/ui/EditableText.vue'

describe('UiEditableText', () => {
  it('applies the Tailwind font size to the static text and input', async () => {
    const wrapper = await mountSuspended(UiEditableText, {
      props: {
        modelValue: 'Title',
        placeholder: 'Placeholder',
        size: 'xl'
      }
    })

    expect(wrapper.find('p').classes()).toContain('text-xl')

    await wrapper.find('p').trigger('click')
    await flushPromises()

    const input = wrapper.find('input')
    expect(input.exists()).toBe(true)
    expect(input.classes()).toContain('text-xl')
    expect(input.classes()).toContain('p-2')
    expect(input.classes()).not.toContain('text-base/5')
    expect(input.classes()).not.toContain('md:text-sm')

    await wrapper.setProps({ multiline: true })
    const textarea = wrapper.find('textarea')
    expect(textarea.exists()).toBe(true)
    expect(textarea.classes()).toContain('text-xl')
    expect(textarea.classes()).toContain('p-2')
  })

  it('commits on blur and discards the draft on escape', async () => {
    const wrapper = await mountSuspended(UiEditableText, {
      props: {
        modelValue: 'Title',
        placeholder: 'Placeholder',
        maxlength: 32
      }
    })

    await wrapper.find('p').trigger('click')
    await flushPromises()

    const input = wrapper.find('input')
    expect(input.attributes('maxlength')).toBe('32')

    await input.setValue('Changed')
    await input.trigger('blur')
    const updates = wrapper.emitted('update:modelValue')
    expect(updates).toEqual([['Changed']])

    await wrapper.setProps({ modelValue: 'Changed' })
    await wrapper.find('p').trigger('click')
    await flushPromises()

    const cancelInput = wrapper.find('input')
    await cancelInput.setValue('Discarded')
    await cancelInput.trigger('keydown.esc')

    expect(wrapper.emitted('update:modelValue')).toEqual([['Changed']])
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.find('p').text()).toBe('Changed')
  })
})
