import { describe, expect, it } from 'vite-plus/test'
import type { App } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { createPinia, setActivePinia } from 'pinia'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { Slice } from '@tiptap/pm/model'
import EditorMarkdown from '../../app/components/editor/Markdown.vue'
import { MarkdownClipboard } from '../../app/utils/editor/extensions/MarkdownClipboard'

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
