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
    expect(wrapper.find('p button').exists()).toBe(true)

    await wrapper.find('p button').trigger('click')
    await flushPromises()

    const input = wrapper.find('input')
    expect(input.exists()).toBe(true)
    expect(input.attributes('aria-label')).toBe('Placeholder')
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

    await wrapper.find('p button').trigger('click')
    await flushPromises()

    const input = wrapper.find('input')
    expect(input.attributes('maxlength')).toBe('32')

    await input.setValue('Changed')
    await input.trigger('blur')
    const updates = wrapper.emitted('update:modelValue')
    expect(updates).toEqual([['Changed']])

    await wrapper.setProps({ modelValue: 'Changed' })
    await wrapper.find('p button').trigger('click')
    await flushPromises()

    const cancelInput = wrapper.find('input')
    await cancelInput.setValue('Discarded')
    await cancelInput.trigger('keydown.esc')

    expect(wrapper.emitted('update:modelValue')).toEqual([['Changed']])
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.find('p').text()).toBe('Changed')
  })

  it('uses the edit label for the field and keeps the heading wrapper', async () => {
    const wrapper = await mountSuspended(UiEditableText, {
      props: {
        modelValue: 'Title',
        placeholder: 'Title...',
        editLabel: 'Title',
        tag: 'h1'
      }
    })

    expect(wrapper.find('h1 button').text()).toBe('Title')

    await wrapper.find('h1 button').trigger('click')
    await flushPromises()

    expect(wrapper.find('input').attributes('aria-label')).toBe('Title')
  })

  it('places the route focus target on the heading element', async () => {
    const wrapper = await mountSuspended(UiEditableText, {
      props: {
        modelValue: '',
        placeholder: 'Title...',
        tag: 'h1',
        pageTitle: true
      }
    })

    const heading = wrapper.find('h1')
    expect(heading.attributes('tabindex')).toBe('-1')
    expect(heading.attributes('data-page-title')).toBeDefined()
  })
})
