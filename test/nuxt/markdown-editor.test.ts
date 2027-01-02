import { describe, expect, it, vi } from 'vite-plus/test'
import type { App } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { createPinia, setActivePinia } from 'pinia'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { ListKeymap, TaskList } from '@tiptap/extension-list'
import { Markdown } from '@tiptap/markdown'
import { Slice } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import EditorMarkdown from '../../app/components/editor/Markdown.vue'
import { MarkdownClipboard } from '../../app/utils/editor/extensions/MarkdownClipboard'
import { ChecklistItem } from '../../app/utils/editor/extensions/ChecklistItem'

const tick = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms))

function paste(element: Element, text: string, html = '', vscode = '') {
  const types = ['text/plain']
  if (html) types.push('text/html')
  if (vscode) types.push('vscode-editor-data')
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      types,
      getData: (type: string) =>
        type === 'text/plain'
          ? text
          : type === 'text/html'
            ? html
            : type === 'vscode-editor-data'
              ? vscode
              : ''
    }
  })
  element.dispatchEvent(event)
}

/** Markdown the component emitted last through `update:modelValue`. */
function lastEmitted(wrapper: { emitted: (name: string) => unknown[] }): string {
  const events = wrapper.emitted('update:modelValue') ?? []
  const last = events[events.length - 1]?.[0]
  return typeof last === 'string' ? last : ''
}

/**
 * `mountSuspended` mounts the component without the Nuxt app plugins, so the
 * toolbar's `$t` (provided in production by @nuxtjs/i18n) is missing. Render the
 * keys verbatim.
 */
const i18nStub = {
  install(app: App) {
    app.config.globalProperties.$t = (key: string) => key
  }
}

function mountEditor(
  content: string,
  props: { maxLength?: number | null } = {}
) {
  setActivePinia(createPinia())
  return mountSuspended(EditorMarkdown, {
    props: { modelValue: content, ...props },
    global: { plugins: [i18nStub] }
  })
}

describe('Markdown projection of empty paragraphs', () => {
  it('keeps a trailing empty paragraph when the document is edited', async () => {
    const wrapper = await mountEditor('a\n\n')
    await tick()
    expect(wrapper.findAll('p')).toHaveLength(2)

    paste(wrapper.find('.ProseMirror').element, '## X')
    await tick()

    // `\n\n` after `a` is what spells the trailing empty paragraph.
    expect(lastEmitted(wrapper)).toBe('## X\n\na\n\n')

    wrapper.unmount()
  })

  it('writes a leading empty paragraph as a leading line break', () => {
    // What `onUpdate` stores when the body starts with a blank line.
    const editor = new Editor({
      extensions: [StarterKit, Markdown],
      content: '\n\na',
      contentType: 'markdown'
    })

    expect(editor.getHTML()).toBe('<p></p><p>a</p>')
    expect(editor.getMarkdown()).toBe('\n\na')

    editor.destroy()
  })

  it('renders a leading empty paragraph from stored Markdown', async () => {
    const wrapper = await mountEditor('\n\na')
    await tick()

    expect(wrapper.findAll('p')).toHaveLength(2)

    wrapper.unmount()
  })
})

describe('Markdown paste into the editor', () => {
  it('keeps a blank line between paragraphs through a paste round-trip', async () => {
    const wrapper = await mountEditor('')
    await tick()

    paste(wrapper.find('.ProseMirror').element, 'a\n\n\n\nb')
    await tick()

    expect(lastEmitted(wrapper)).toBe('a\n\n\n\nb')
    expect(wrapper.findAll('p')).toHaveLength(3)

    wrapper.unmount()
  })

  it('pastes multi-block markdown without merging it into the current paragraph', async () => {
    const wrapper = await mountEditor('antes')
    await tick()

    paste(
      wrapper.find('.ProseMirror').element,
      '## Título\n\nTexto **negrita**\n\n- uno\n- dos\n\n- [ ] tarea\n\n```js\nconst x = 1\n```'
    )
    await tick()

    expect(wrapper.find('h2').text()).toBe('Título')
    expect(wrapper.find('ul[data-type="taskList"]').exists()).toBe(true)
    expect(wrapper.find('pre code.language-js').exists()).toBe(true)

    const paragraphs = wrapper.findAll('p').map((p) => p.text())
    expect(paragraphs.some((text) => text.includes('antes'))).toBe(true)
    expect(paragraphs.some((text) => text.includes('antesTítulo'))).toBe(false)

    const markdown = lastEmitted(wrapper)
    expect(markdown).toContain('## Título')
    expect(markdown).toContain('- [ ] tarea')

    wrapper.unmount()
  })

  it('parses mixed bullet/task lists as separate lists', async () => {
    const wrapper = await mountEditor('- normal\n\n- [ ] tarea')
    await tick()

    expect(wrapper.findAll('ul')).toHaveLength(2)
    // `TaskItem` renders through a node view: the item carries `data-checked`
    // and no `data-type` attribute.
    const taskList = wrapper.find('ul[data-type="taskList"]')
    expect(taskList.exists()).toBe(true)
    expect(taskList.findAll('li')).toHaveLength(1)
    expect(taskList.find('li div p').text()).toBe('tarea')
    expect(wrapper.find('ul:not([data-type]) li p').text()).toBe('normal')

    wrapper.unmount()
  })

  it('keeps rich HTML formatting instead of parsing it as Markdown', async () => {
    const wrapper = await mountEditor('antes')
    await tick()

    paste(
      wrapper.find('.ProseMirror').element,
      '# markdown',
      '<h1>html</h1><p><strong>rich</strong></p>'
    )
    await tick()

    expect(wrapper.find('h1').text()).toBe('html')
    expect(wrapper.find('strong').text()).toBe('rich')
    const paragraphs = wrapper.findAll('p').map((p) => p.text())
    expect(paragraphs.some((text) => text.includes('antes'))).toBe(true)
    expect(paragraphs.some((text) => text.includes('anteshtml'))).toBe(false)

    wrapper.unmount()
  })

  it('parses Markdown when the HTML only highlights syntax', async () => {
    const wrapper = await mountEditor('')
    await tick()

    paste(
      wrapper.find('.ProseMirror').element,
      '# Título',
      '<div><span style="color:#0a0"># Título</span></div>'
    )
    await tick()

    expect(wrapper.find('h1').text()).toBe('Título')

    wrapper.unmount()
  })

  it('forces the Markdown path for VSCode clipboard data', async () => {
    const wrapper = await mountEditor('')
    await tick()

    paste(
      wrapper.find('.ProseMirror').element,
      '## Título',
      '<pre><code>## Título</code></pre>',
      '{}'
    )
    await tick()

    expect(wrapper.find('h2').text()).toBe('Título')

    wrapper.unmount()
  })
})

describe('Markdown length limit', () => {
  it('truncates a paste to the remaining budget instead of rejecting it', async () => {
    const wrapper = await mountEditor('', { maxLength: 10 })
    await tick()

    expect(wrapper.text()).not.toContain('/10')
    expect(wrapper.find('p[id]').exists()).toBe(false)

    paste(wrapper.find('.ProseMirror').element, '1234567890abcdef')
    await tick()

    expect(lastEmitted(wrapper)).toBe('1234567890')
    expect(wrapper.text()).toContain('10/10')
    expect(wrapper.find('.ProseMirror').attributes('aria-describedby')).toBe(
      wrapper.find('p[id]').attributes('id')
    )

    wrapper.unmount()
  })

  it('uses the space left by existing content', async () => {
    const wrapper = await mountEditor('1234567', { maxLength: 10 })
    await tick()

    paste(wrapper.find('.ProseMirror').element, 'abcdef')
    await tick()

    expect(lastEmitted(wrapper)).toBe('abc1234567')

    wrapper.unmount()
  })
})

describe('MarkdownClipboard', () => {
  it('copies the selection as Markdown', () => {
    const editor = new Editor({
      extensions: [StarterKit, Markdown, MarkdownClipboard],
      content:
        '<h2>T</h2><p>texto <strong>negrita</strong></p><ul><li><p>uno</p></li></ul>'
    })

    const { text } = editor.view.serializeForClipboard(
      new Slice(editor.state.doc.content, 0, 0)
    )
    expect(text).toBe('## T\n\ntexto **negrita**\n\n- uno')

    editor.destroy()
  })
})

describe('Markdown tables', () => {
  it('renders a table from stored Markdown', async () => {
    const wrapper = await mountEditor('| a | b |\n| --- | --- |\n| 1 | 2 |')
    await tick()

    expect(wrapper.find('table').exists()).toBe(true)
    expect(wrapper.findAll('th').map((th) => th.text())).toEqual(['a', 'b'])
    expect(wrapper.findAll('tbody td').map((td) => td.text())).toEqual(['1', '2'])

    wrapper.unmount()
  })

  it('pastes a GFM table', async () => {
    const wrapper = await mountEditor('')
    await tick()

    paste(wrapper.find('.ProseMirror').element, '| a | b |\n| --- | --- |\n| 1 | 2 |')
    await tick()

    expect(wrapper.find('table').exists()).toBe(true)
    expect(wrapper.findAll('th').map((th) => th.text())).toEqual(['a', 'b'])
    expect(wrapper.findAll('tbody td').map((td) => td.text())).toEqual(['1', '2'])

    wrapper.unmount()
  })

  it('pastes an HTML table', async () => {
    const wrapper = await mountEditor('')
    await tick()

    paste(
      wrapper.find('.ProseMirror').element,
      'a\tb\n1\t2',
      '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>'
    )
    await tick()

    expect(wrapper.find('table').exists()).toBe(true)
    expect(wrapper.findAll('th').map((th) => th.text())).toEqual(['a', 'b'])
    expect(wrapper.findAll('tbody td').map((td) => td.text())).toEqual(['1', '2'])

    wrapper.unmount()
  })
})

describe('Checklist items', () => {
  function mountChecklistEditor(content: string): Editor {
    return new Editor({
      extensions: [
        StarterKit.configure({ listKeymap: false }),
        ListKeymap.configure({
          listTypes: [{ itemName: 'listItem', wrapperNames: ['bulletList', 'orderedList'] }]
        }),
        Markdown,
        TaskList,
        ChecklistItem.configure({ nested: true })
      ],
      content,
      contentType: 'markdown'
    })
  }

  function taskItemPositions(editor: Editor): number[] {
    const positions: number[] = []
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'taskItem') positions.push(pos)
    })
    return positions
  }

  function placeCaretInItem(editor: Editor, index: number): void {
    const pos = taskItemPositions(editor)[index]
    if (pos === undefined) throw new Error(`Missing task item ${index}`)
    editor.commands.setTextSelection(TextSelection.create(editor.state.doc, pos + 2))
  }

  function pressBackspace(editor: Editor): void {
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })
    )
  }

  function pressAndroidBackspace(editor: Editor): InputEvent {
    const keydown = new KeyboardEvent('keydown', {
      key: 'Unidentified',
      bubbles: true,
      cancelable: true
    })
    Object.defineProperty(keydown, 'keyCode', { value: 229 })
    editor.view.dom.dispatchEvent(keydown)

    const beforeinput = new InputEvent('beforeinput', {
      inputType: 'deleteContentBackward',
      bubbles: true,
      cancelable: true
    })
    editor.view.dom.dispatchEvent(beforeinput)
    return beforeinput
  }

  it('toggles a checkbox without focusing the editor or moving the selection', () => {
    const editor = mountChecklistEditor('- [ ] uno\n- [ ] dos')
    placeCaretInItem(editor, 1)
    const selectionBefore = editor.state.selection.from
    const focusSpy = vi.spyOn(editor.view, 'focus')

    const checkbox = editor.view.dom.querySelector<HTMLInputElement>('input[type="checkbox"]')
    expect(checkbox).toBeTruthy()
    const pointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    checkbox!.dispatchEvent(pointerDown)
    checkbox!.checked = true
    checkbox!.dispatchEvent(new Event('change', { bubbles: true }))

    expect(pointerDown.defaultPrevented).toBe(true)
    expect(focusSpy).not.toHaveBeenCalled()
    expect(editor.state.selection.from).toBe(selectionBefore)
    expect(checkbox!.checked).toBe(true)
    expect(editor.getMarkdown().trimEnd()).toBe('- [x] uno\n- [ ] dos')

    focusSpy.mockRestore()
    editor.destroy()
  })

  it('removes an empty item in the middle without splitting the list', () => {
    const editor = mountChecklistEditor('- [ ] uno\n- [ ] \n- [ ] tres')
    placeCaretInItem(editor, 1)

    pressBackspace(editor)

    expect(editor.getMarkdown().trimEnd()).toBe('- [ ] uno\n- [ ] tres')
    const blocks = editor.getJSON().content ?? []
    expect(blocks.filter((node) => node.type === 'taskList')).toHaveLength(1)
    expect(blocks[0]?.content?.map((item) => item.content?.[0]?.content?.[0]?.text)).toEqual([
      'uno',
      'tres'
    ])
    expect(editor.state.selection.$from.parent.textContent).toBe('uno')
    expect(editor.state.selection.$from.parentOffset).toBe('uno'.length)

    editor.destroy()
  })

  it('removes an empty last item instead of adding a blank line', () => {
    const editor = mountChecklistEditor('- [ ] uno\n- [ ] tres\n- [ ] ')
    placeCaretInItem(editor, 2)

    pressBackspace(editor)

    expect(editor.getMarkdown().trimEnd()).toBe('- [ ] uno\n- [ ] tres')
    const blocks = editor.getJSON().content ?? []
    expect(blocks.filter((node) => node.type === 'taskList')).toHaveLength(1)
    expect(blocks[0]?.content?.map((item) => item.content?.[0]?.content?.[0]?.text)).toEqual([
      'uno',
      'tres'
    ])
    expect(editor.state.selection.$from.parent.textContent).toBe('tres')
    expect(editor.state.selection.$from.parentOffset).toBe('tres'.length)

    editor.destroy()
  })

  it('removes an empty first item and puts the caret at the start of the next', () => {
    const editor = mountChecklistEditor('- [ ] \n- [ ] tres')
    placeCaretInItem(editor, 0)

    pressBackspace(editor)

    expect(editor.getMarkdown().trimEnd()).toBe('- [ ] tres')
    expect(editor.state.selection.$from.parent.textContent).toBe('tres')
    expect(editor.state.selection.$from.parentOffset).toBe(0)

    editor.destroy()
  })

  it('removes an empty last item on Android soft-keyboard Backspace', () => {
    const editor = mountChecklistEditor('- [ ] uno\n- [ ] tres\n- [ ] ')
    placeCaretInItem(editor, 2)

    const beforeinput = pressAndroidBackspace(editor)

    expect(beforeinput.defaultPrevented).toBe(true)
    expect(editor.getMarkdown().trimEnd()).toBe('- [ ] uno\n- [ ] tres')
    const blocks = editor.getJSON().content ?? []
    expect(blocks.filter((node) => node.type === 'taskList')).toHaveLength(1)
    expect(editor.state.selection.$from.parent.textContent).toBe('tres')
    expect(editor.state.selection.$from.parentOffset).toBe('tres'.length)

    editor.destroy()
  })

  it('leaves Android Backspace untouched when the checklist item has text', () => {
    const editor = mountChecklistEditor('- [ ] uno\n- [ ] dos')
    placeCaretInItem(editor, 1)
    editor.commands.setTextSelection(editor.state.selection.from + 'dos'.length)

    const beforeinput = pressAndroidBackspace(editor)

    expect(beforeinput.defaultPrevented).toBe(false)
    expect(editor.getMarkdown().trimEnd()).toBe('- [ ] uno\n- [ ] dos')

    editor.destroy()
  })

  it('turns a lone empty checklist item into a paragraph', () => {
    const editor = mountChecklistEditor('- [ ] ')
    placeCaretInItem(editor, 0)

    pressBackspace(editor)

    const blocks = editor.getJSON().content ?? []
    expect(blocks.some((node) => node.type === 'taskList')).toBe(false)
    expect(blocks[0]?.type).toBe('paragraph')
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')

    editor.destroy()
  })

  it('outdents an empty nested item on the first Backspace and removes it on the next', () => {
    const editor = mountChecklistEditor('- [ ] uno\n  - [ ] \n- [ ] dos')
    placeCaretInItem(editor, 1)

    pressBackspace(editor)
    expect(editor.getMarkdown().trimEnd()).toBe('- [ ] uno\n- [ ] \n- [ ] dos')

    pressBackspace(editor)
    expect(editor.getMarkdown().trimEnd()).toBe('- [ ] uno\n- [ ] dos')
    expect(editor.state.selection.$from.parent.textContent).toBe('uno')

    editor.destroy()
  })

  it('mounts the custom checklist in the editor component', async () => {
    const wrapper = await mountEditor('- [ ] uno\n- [ ] dos')
    await tick()
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus')

    const checkbox = wrapper.find('input[type="checkbox"]')
    ;(checkbox.element as HTMLInputElement).checked = true
    await checkbox.trigger('change')
    await tick()

    expect(focusSpy).not.toHaveBeenCalled()
    expect(checkbox.element).toHaveProperty('checked', true)
    expect(lastEmitted(wrapper).trimEnd()).toBe('- [x] uno\n- [ ] dos')

    focusSpy.mockRestore()
    wrapper.unmount()
  })
})
