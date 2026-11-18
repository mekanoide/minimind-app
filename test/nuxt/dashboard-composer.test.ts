import { describe, expect, it, beforeEach } from 'vite-plus/test'
import type { App } from 'vue'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import DashboardComposer from '../../app/components/DashboardComposer.vue'
import MarkdownEditor from '../../app/components/MarkdownEditor.vue'

/**
 * `mountSuspended` mounts the component without the Nuxt app plugins, so `$t`
 * (provided in production by @nuxtjs/i18n) is missing. Render keys verbatim.
 */
const i18nStub = {
  install(app: App) {
    app.config.globalProperties.$t = (key: string) => key
  }
}

function mountComposer(
  props: { disabled?: boolean; draftKey?: string } = {}
) {
  return mountSuspended(DashboardComposer, {
    props: {
      contentPlaceholder: 'content_markdown_placeholder',
      titlePlaceholder: 'title_placeholder',
      draftKey: 'notes',
      ...props
    },
    global: {
      plugins: [i18nStub],
      // The label picker is not what these cases exercise.
      stubs: { LabelSelectionButton: true, LabelList: true }
    }
  })
}

/** Types content the way the real editor does: through its model. */
async function typeContent(wrapper: VueWrapper, content: string) {
  wrapper.findComponent(MarkdownEditor).vm.$emit('update:modelValue', content)
  await nextTick()
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('DashboardComposer', () => {
  it('starts as a bare content line and reveals the title once there is content', async () => {
    const wrapper = await mountComposer()
    await nextTick()

    expect(wrapper.find('.tiptap').exists()).toBe(true)
    // A quick capture asks for content, not for a title.
    expect(wrapper.find('input').exists()).toBe(false)

    await typeContent(wrapper, 'Comprar pan')

    expect(wrapper.find('input').exists()).toBe(true)
    expect(wrapper.text()).toContain('create')

    wrapper.unmount()
  })

  it('creates on Mod-Enter without a title and collapses again', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    await wrapper
      .find('.tiptap')
      .trigger('keydown', { key: 'Enter', ctrlKey: true })

    expect(wrapper.emitted('create')?.[0]?.[0]).toEqual({
      title: '',
      content: 'Comprar pan',
      labels: []
    })

    await nextTick()
    // Submission clears the draft, so the title field goes away again.
    expect(wrapper.find('input').exists()).toBe(false)

    wrapper.unmount()
  })

  it('creates on Enter in the title with the typed title', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    const title = wrapper.find('input')
    await title.setValue('Lista de la compra')
    await title.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('create')?.[0]?.[0]).toEqual({
      title: 'Lista de la compra',
      content: 'Comprar pan',
      labels: []
    })

    wrapper.unmount()
  })

  it('creates from the explicit button', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    const createButton = wrapper
      .findAll('button')
      .find((button) => button.text() === 'create')
    expect(createButton).toBeDefined()

    await createButton!.trigger('click')

    expect(wrapper.emitted('create')?.[0]?.[0]).toEqual({
      title: '',
      content: 'Comprar pan',
      labels: []
    })

    wrapper.unmount()
  })

  it('expands the draft to the full note page instead of creating in place', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')
    await wrapper.find('input').setValue('Lista de la compra')

    // `$t` renders keys verbatim in this environment.
    await wrapper
      .find('button[aria-label="open_full_screen"]')
      .trigger('click')

    expect(wrapper.emitted('expand')?.[0]?.[0]).toEqual({
      title: 'Lista de la compra',
      content: 'Comprar pan',
      labels: []
    })
    expect(wrapper.emitted('create')).toBeUndefined()

    wrapper.unmount()
  })

  it('keeps the draft when the layout remounts the composer', async () => {
    const first = await mountComposer()
    await nextTick()
    await typeContent(first, 'Comprar pan')
    await first.find('input').setValue('Lista de la compra')
    // The mobile and desktop layouts mount different headers, so crossing the
    // breakpoint destroys this instance and mounts a new one.
    first.unmount()

    const second = await mountComposer()
    await nextTick()

    expect(
      (second.find('input').element as HTMLInputElement).value
    ).toBe('Lista de la compra')
    expect(second.find('.tiptap').text()).toContain('Comprar pan')

    second.unmount()
  })

  it('does not resurrect the draft after it was created', async () => {
    const first = await mountComposer()
    await nextTick()
    await typeContent(first, 'Comprar pan')
    await first.find('.tiptap').trigger('keydown', { key: 'Enter', ctrlKey: true })
    first.unmount()

    const second = await mountComposer()
    await nextTick()

    expect(second.find('input').exists()).toBe(false)
    expect(second.find('.tiptap').text()).toBe('')

    second.unmount()
  })

  it('starts empty when another page claims the draft slot', async () => {
    const notes = await mountComposer()
    await nextTick()
    await typeContent(notes, 'Comprar pan')
    notes.unmount()

    const tasks = await mountComposer({ draftKey: 'tasks' })
    await nextTick()

    expect(tasks.find('input').exists()).toBe(false)
    expect(tasks.find('.tiptap').text()).toBe('')

    tasks.unmount()
  })

  it('is not editable in a read-only Space', async () => {
    const wrapper = await mountComposer({ disabled: true })
    await nextTick()

    expect(wrapper.find('.tiptap').attributes('contenteditable')).toBe('false')
    expect(wrapper.find('input').exists()).toBe(false)

    wrapper.unmount()
  })
})
