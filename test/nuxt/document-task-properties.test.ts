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

const global = {
  stubs,
  mocks: { $t: (key: string) => key }
}

function mount() {
  return mountSuspended(TaskProperties, {
    props: { status: 'idea', priority: false, due: null },
    global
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

  it('toggles high priority on and off', async () => {
    const wrapper = await mount()
    const toggle = buttonByText(wrapper, 'priority.high_priority')

    expect(toggle?.attributes('aria-pressed')).toBe('false')

    await toggle?.trigger('click')
    expect(wrapper.emitted('update:priority')).toEqual([[true]])

    await wrapper.setProps({ priority: true })
    expect(toggle?.attributes('aria-pressed')).toBe('true')

    await toggle?.trigger('click')
    expect(wrapper.emitted('update:priority')).toEqual([[true], [false]])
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
        priority: false,
        due: new Date(2026, 11, 14).getTime()
      },
      global
    })

    await wrapper.find('button[aria-label^="views.due_date:"]').trigger('click')
    await buttonByText(wrapper, 'views.clear')?.trigger('click')

    expect(wrapper.emitted('update:due')).toEqual([[null]])
  })

  it('renders all three controls in the horizontal bar', async () => {
    const wrapper = await mount()

    expect(buttonByText(wrapper, 'tasks.ideas')?.attributes('aria-pressed')).toBe('true')
    expect(buttonByText(wrapper, 'priority.high_priority')?.attributes('aria-pressed')).toBe(
      'false'
    )
    expect(buttonByText(wrapper, 'views.no_due_date')).toBeDefined()
    expect(wrapper.find('[role="group"][aria-label="views.status"]').exists()).toBe(true)
    expect(buttonByText(wrapper, 'views.no_due_date')?.attributes('aria-haspopup')).toBe('dialog')
  })
})
