import { describe, expect, it } from 'vite-plus/test'
import type { App } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { createPinia, setActivePinia } from 'pinia'
import * as Y from 'yjs'
import { XmlElement, XmlText } from 'yjs'
import type { Doc } from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import EditorMarkdown from '../../app/components/editor/Markdown.vue'
import {
  createDocumentDoc,
  hasBodyContent
} from '../../app/services/document-crdt'

const tick = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * `mountSuspended` mounts the component without the Nuxt app plugins and
 * without an active Pinia, while the editor tree reads the search store and
 * localises its toolbar. Install both here.
 */
const i18nStub = {
  install(app: App) {
    app.config.globalProperties.$t = (key: string) => key
  }
}

function mountCollabEditor(props: {
  collab: { doc: Doc; field?: string; awareness?: Awareness | null }
  seedMarkdown?: string
}) {
  setActivePinia(createPinia())
  return mountSuspended(EditorMarkdown, {
    props,
    global: { plugins: [i18nStub] }
  })
}

describe('EditorMarkdown bound to a Y.Doc', () => {
  it('seeds an empty collaborative document from Markdown', async () => {
    const doc = createDocumentDoc()

    const wrapper = await mountCollabEditor({
      collab: { doc },
      seedMarkdown: '# Hi there'
    })
    await tick()

    expect(hasBodyContent(doc)).toBe(true)
    expect(doc.getXmlFragment('body').toString()).toContain('Hi there')

    wrapper.unmount()
    doc.destroy()
  })

  it('renders the body already in the document instead of the Markdown model', async () => {
    const doc = createDocumentDoc()
    // Simulate a body that arrived from the log before the editor opened.
    const paragraph = new XmlElement('paragraph')
    const text = new XmlText()
    text.insert(0, 'from the log')
    paragraph.insert(0, [text])
    doc.getXmlFragment('body').insert(0, [paragraph])

    const wrapper = await mountCollabEditor({
      collab: { doc },
      seedMarkdown: 'stale markdown'
    })
    await tick()

    const html = wrapper.html()
    expect(html).toContain('from the log')
    expect(html).not.toContain('stale markdown')

    wrapper.unmount()
    doc.destroy()
  })

  it('turns a mermaid fence stored as a code block into a diagram', async () => {
    const doc = createDocumentDoc()
    // Before the diagram node existed, the editor stored the fence as a plain
    // code block. The Y.Doc is the source of truth, so opening it must migrate
    // the block instead of waiting for a Markdown round-trip.
    const block = new XmlElement('codeBlock')
    block.setAttribute('language', 'mermaid')
    const text = new XmlText()
    text.insert(0, 'flowchart TD\n  A-->B\n```')
    block.insert(0, [text])
    doc.getXmlFragment('body').insert(0, [block])

    const wrapper = await mountCollabEditor({ collab: { doc } })
    await tick()

    expect(wrapper.html()).toContain('data-type="mermaid"')

    wrapper.unmount()
    doc.destroy()
  })
})

describe('EditorMarkdown with presence', () => {
  it('mounts with an awareness instance and keeps rendering the body', async () => {
    const doc = createDocumentDoc()
    const awareness = new Awareness(doc)
    awareness.setLocalStateField('user', { name: 'blue fox', color: 'red' })

    const wrapper = await mountCollabEditor({
      collab: { doc, awareness },
      seedMarkdown: '# With presence'
    })
    await tick()

    expect(wrapper.html()).toContain('With presence')

    wrapper.unmount()
    awareness.destroy()
    doc.destroy()
  })
})

/** First text node of the bound fragment: where a peer cursor can sit. */
function firstXmlText(node: Y.XmlFragment | Y.XmlElement | Y.XmlText): Y.XmlText | null {
  if (node instanceof Y.XmlText) return node
  for (const child of node.toArray() as Array<Y.XmlElement | Y.XmlText>) {
    const found = firstXmlText(child)
    if (found) return found
  }
  return null
}

/** Publishes a peer in the awareness state the way the transport does. */
function addPeer(
  awareness: Awareness,
  doc: Y.Doc,
  input: { clientId: number; name: string; color: string; at?: number }
): void {
  const state: Record<string, unknown> = {
    user: { name: input.name, color: input.color }
  }
  if (input.at !== undefined) {
    // The plugin reads the cursor with `createRelativePositionFromJSON`, so the
    // awareness state carries the position object, not encoded bytes. This is
    // exactly what the cursor plugin publishes on a local selection change.
    const fragment = doc.getXmlFragment('body')
    const position = Y.createRelativePositionFromTypeIndex(fragment, input.at)
    state.cursor = { anchor: position, head: position }
  }
  awareness.states.set(input.clientId, state)
  awareness.emit('change', [{ added: [input.clientId], updated: [], removed: [] }, 'test'])
}

describe('presence carets', () => {
  it('draws a peer with a cursor as a labelled flag in their colour', async () => {
    const doc = createDocumentDoc()
    const awareness = new Awareness(doc)
    awareness.setLocalStateField('user', { name: 'blue fox', color: '#2563eb' })

    const wrapper = await mountCollabEditor({
      collab: { doc, awareness },
      seedMarkdown: '# Title text'
    })
    await tick()

    addPeer(awareness, doc, {
      clientId: 4242,
      name: 'green owl',
      color: '#e11d48',
      at: 2
    })
    await tick(400)

    const html = wrapper.html()
    expect(html).toContain('collaboration-carets__caret')
    expect(html).toContain('green owl')
    // The caret paints with the peer's colour, not the sanitised fallback.
    expect(html).toContain('#e11d48')

    wrapper.unmount()
    awareness.destroy()
    doc.destroy()
  })

  it('does not paint a peer that has no cursor in this document', async () => {
    const doc = createDocumentDoc()
    const awareness = new Awareness(doc)
    awareness.setLocalStateField('user', { name: 'blue fox', color: '#2563eb' })

    const wrapper = await mountCollabEditor({
      collab: { doc, awareness },
      seedMarkdown: '# Title text'
    })
    await tick()

    addPeer(awareness, doc, { clientId: 4343, name: 'green owl', color: '#e11d48' })
    await tick(400)

    // No cursor means no decoration: a name alone must never land in the body.
    expect(wrapper.html()).not.toContain('green owl')

    wrapper.unmount()
    awareness.destroy()
    doc.destroy()
  })
})
