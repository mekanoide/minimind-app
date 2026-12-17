import { describe, expect, it } from 'vite-plus/test'
import { defineComponent, ref } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import TaskProperties from '../../app/components/document/TaskProperties.vue'

mockNuxtImport('useI18n', () => () => ({
  t: (key: string) => key,
  locale: ref('es-ES')
}))

const UCalendarStub = defineComponent({
  name: 'UCalendar',
  props: { modelValue: Object },
  emits: ['update:modelValue'],
  template:
    '<button type="button" data-calendar @click="$emit(\'update:modelValue\', { year: 2026, month: 12, day: 14 })">pick</button>'
})

const stubs = { UCalendar: UCalendarStub }

function mount(variant?: 'sidebar' | 'bar') {
  return mountSuspended(TaskProperties, {
    props: { status: 'idea', priority: null, due: null, variant },
    global: { stubs }
  })
}

function buttonByText(
  wrapper: Awaited<ReturnType<typeof mount>>,
  text: string
) {
  return wrapper.findAll('button').find((button) => button.text() === text)
}

describe('DocumentTaskProperties', () => {
  it('emits the chosen status', async () => {
    const wrapper = await mount()

    await buttonByText(wrapper, 'tasks.in_progress')?.trigger('click')

    expect(wrapper.emitted('update:status')).toEqual([['doing']])
  })

  it('treats the missing priority as medium', async () => {
    const wrapper = await mount()

    expect(buttonByText(wrapper, 'priority.medium')?.attributes('aria-pressed')).toBe(
      'true'
    )

    await buttonByText(wrapper, 'priority.high')?.trigger('click')

    expect(wrapper.emitted('update:priority')).toEqual([['high']])
  })

  it('picks the deadline from the calendar', async () => {
    const wrapper = await mount()

    expect(wrapper.find('[data-calendar]').exists()).toBe(false)
    await buttonByText(wrapper, 'views.no_due_date')?.trigger('click')
    await wrapper.find('[data-calendar]').trigger('click')

    expect(wrapper.emitted('update:due')).toEqual([
      [new Date(2026, 11, 14).getTime()]
    ])
    expect(wrapper.find('[data-calendar]').exists()).toBe(false)
  })

  it('offers a clear action when a deadline is set', async () => {
    const wrapper = await mountSuspended(TaskProperties, {
      props: {
        status: 'idea',
        priority: null,
        due: new Date(2026, 11, 14).getTime()
      },
      global: { stubs }
    })

    await buttonByText(wrapper, 'views.clear')?.trigger('click')

    expect(wrapper.emitted('update:due')).toEqual([[null]])
  })

  it('renders the compact bar variant with all three controls', async () => {
    const wrapper = await mount('bar')

    expect(buttonByText(wrapper, 'tasks.ideas')?.attributes('aria-pressed')).toBe('true')
    expect(buttonByText(wrapper, 'priority.medium')?.attributes('aria-pressed')).toBe('true')
    expect(buttonByText(wrapper, 'views.no_due_date')).toBeDefined()
  })
})
