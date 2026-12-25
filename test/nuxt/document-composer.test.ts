import { afterEach, describe, expect, it, beforeEach, vi } from 'vite-plus/test'
import type { App } from 'vue'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import DocumentComposer from '../../app/components/document/Composer.vue'
import EditorMarkdown from '../../app/components/editor/Markdown.vue'
import { useComposerDraftStore } from '../../app/stores/composerDraft'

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
  props: {
    disabled?: boolean
    draftKey?: string
    contentMaxLength?: number | null
  } = {}
) {
  return mountSuspended(DocumentComposer, {
    props: {
      draftKey: 'notes',
      ...props
    },
    global: {
      plugins: [i18nStub],
      // The label picker is not what these cases exercise.
      stubs: {
        LabelSelectionButton: true
      }
    }
  })
}

/** Types content the way the real editor does: through its model. */
async function typeContent(wrapper: VueWrapper, content: string) {
  wrapper.findComponent(EditorMarkdown).vm.$emit('update:modelValue', content)
  await nextTick()
}

/** Lets the autosave debounce elapse. */
async function runAutosave() {
  vi.advanceTimersByTime(600)
  await nextTick()
}

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('DocumentComposer', () => {
  it('starts as a bare content line and reveals the title once there is content', async () => {
    const wrapper = await mountComposer()
    await nextTick()

    expect(wrapper.find('.tiptap').exists()).toBe(true)
    expect(wrapper.find('.tiptap').attributes('aria-label')).toBe('editor.content')
    // A quick capture asks for content, not for a title.
    expect(wrapper.find('input').exists()).toBe(false)

    await typeContent(wrapper, 'Comprar pan')

    expect(wrapper.find('input').exists()).toBe(true)
    expect(wrapper.text()).toContain('close')

    wrapper.unmount()
  })

  it('has no create button: the draft is stored while typing', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    expect(wrapper.findAll('button').some((button) => button.text() === 'create')).toBe(false)

    wrapper.unmount()
  })

  it('autosaves the draft once there is content', async () => {
    vi.useFakeTimers()
    const wrapper = await mountComposer()
    await nextTick()

    await typeContent(wrapper, 'Comprar pan')
    await runAutosave()

    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
      title: '',
      content: 'Comprar pan',
      labels: [],
    })

    wrapper.unmount()
  })

  it('does not autosave a draft with no content and no title', async () => {
    vi.useFakeTimers()
    const wrapper = await mountComposer()
    await nextTick()

    await typeContent(wrapper, '   ')
    await runAutosave()

    expect(wrapper.emitted('save')).toBeUndefined()

    wrapper.unmount()
  })

  it('keeps an expanded draft open when it is emptied while focused', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await wrapper.find('section').trigger('focusin')
    expect(wrapper.find('input').exists()).toBe(false)

    await typeContent(wrapper, 'Comprar pan')
    await typeContent(wrapper, '')

    expect(wrapper.find('input').exists()).toBe(true)
    expect(wrapper.emitted('close')).toBeUndefined()

    await wrapper.find('section').trigger('focusout', { relatedTarget: null })

    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.emitted('close')?.[0]?.[0]).toEqual({
      title: '',
      content: '',
      labels: []
    })

    wrapper.unmount()
  })

  it('closes an emptied draft when focus leaves the composer', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')
    await typeContent(wrapper, '')

    await wrapper.find('section').trigger('focusout', { relatedTarget: null })

    expect(wrapper.emitted('close')?.[0]?.[0]).toEqual({
      title: '',
      content: '',
      labels: [],
    })

    wrapper.unmount()
  })

  it('saves instead of closing when focus leaves with content', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    await wrapper.find('section').trigger('focusout', { relatedTarget: null })

    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
      title: '',
      content: 'Comprar pan',
      labels: [],
    })
    expect(wrapper.emitted('close')).toBeUndefined()

    wrapper.unmount()
  })

  it('keeps the draft open when focus moves between its own fields', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    await wrapper
      .find('section')
      .trigger('focusout', { relatedTarget: wrapper.find('.tiptap').element })

    expect(wrapper.emitted('close')).toBeUndefined()

    wrapper.unmount()
  })

  it('closes on Mod-Enter and collapses again', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    await wrapper
      .find('.tiptap')
      .trigger('keydown', { key: 'Enter', ctrlKey: true })

    expect(wrapper.emitted('close')?.[0]?.[0]).toEqual({
      title: '',
      content: 'Comprar pan',
      labels: [],
    })

    await nextTick()
    // Closing clears the draft, so the title field goes away again.
    expect(wrapper.find('input').exists()).toBe(false)

    wrapper.unmount()
  })

  it('closes and unfocuses the composer on Escape', async () => {
    const wrapper = await mountComposer()
    document.body.appendChild(wrapper.element)
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    const editor = wrapper.find('.tiptap').element as HTMLElement
    editor.focus()
    expect(document.activeElement).toBe(editor)

    await wrapper.find('.tiptap').trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('close')?.[0]?.[0]).toEqual({
      title: '',
      content: 'Comprar pan',
      labels: []
    })
    expect(document.activeElement).not.toBe(editor)

    wrapper.unmount()
  })

  it('moves to the body on Enter in the title instead of finishing', async () => {
    const wrapper = await mountComposer()
    await nextTick()
    await typeContent(wrapper, 'Comprar pan')

    const title = wrapper.find('input')
    await title.setValue('Lista de la compra')
    await title.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.find('input').exists()).toBe(true)

    wrapper.unmount()
  })

  it('expands the draft to the full note page instead of finishing it', async () => {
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
      labels: [],
    })
    expect(wrapper.emitted('close')).toBeUndefined()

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

  it('keeps the created note id when the layout remounts', async () => {
    const store = useComposerDraftStore()
    const first = await mountComposer()
    await nextTick()
    await typeContent(first, 'Comprar pan')
    // The page sets this once the first autosave lands.
    store.setNoteId('note-1')
    first.unmount()

    const second = await mountComposer()
    await nextTick()

    expect(store.noteId).toBe('note-1')

    second.unmount()
  })

  it('does not resurrect the draft after it was closed', async () => {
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
    const store = useComposerDraftStore()
    const notes = await mountComposer()
    await nextTick()
    await typeContent(notes, 'Comprar pan')
    store.setNoteId('note-1')
    notes.unmount()

    const tasks = await mountComposer({ draftKey: 'tasks' })
    await nextTick()

    expect(tasks.find('input').exists()).toBe(false)
    expect(tasks.find('.tiptap').text()).toBe('')
    // The other page must not inherit the binding to a note of this one.
    expect(store.noteId).toBeNull()

    tasks.unmount()
  })

  it('clamps the draft to the body length limit before autosaving', async () => {
    vi.useFakeTimers()
    const wrapper = await mountComposer({ contentMaxLength: 10 })
    await nextTick()

    await typeContent(wrapper, '1234567890abcdef')
    await runAutosave()

    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
      title: '',
      content: '1234567890',
      labels: [],
    })
    expect(wrapper.text()).toContain('10/10')

    wrapper.unmount()
  })

  it('is not editable in a read-only Space', async () => {
    const wrapper = await mountComposer({ disabled: true })
    await nextTick()

    expect(wrapper.find('.tiptap').attributes('contenteditable')).toBe('false')
    expect(wrapper.find('input').exists()).toBe(false)

    wrapper.unmount()
  })
})
