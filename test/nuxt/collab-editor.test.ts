import { describe, expect, it } from 'vite-plus/test'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { XmlElement, XmlText } from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import MarkdownEditor from '../../app/components/MarkdownEditor.vue'
import {
  createDocumentDoc,
  hasBodyContent
} from '../../app/services/document-crdt'

const tick = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms))

describe('MarkdownEditor bound to a Y.Doc', () => {
  it('seeds an empty collaborative document from Markdown', async () => {
    const doc = createDocumentDoc()

    const wrapper = await mountSuspended(MarkdownEditor, {
      props: { collab: { doc }, seedMarkdown: '# Hi there' }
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

    const wrapper = await mountSuspended(MarkdownEditor, {
      props: { collab: { doc }, seedMarkdown: 'stale markdown' }
    })
    await tick()

    const html = wrapper.html()
    expect(html).toContain('from the log')
    expect(html).not.toContain('stale markdown')

    wrapper.unmount()
    doc.destroy()
  })
})

describe('MarkdownEditor with presence', () => {
  it('mounts with an awareness instance and keeps rendering the body', async () => {
    const doc = createDocumentDoc()
    const awareness = new Awareness(doc)
    awareness.setLocalStateField('user', { name: 'blue fox', color: 'red' })

    const wrapper = await mountSuspended(MarkdownEditor, {
      props: {
        collab: { doc, awareness },
        seedMarkdown: '# With presence'
      }
    })
    await tick()

    expect(wrapper.html()).toContain('With presence')

    wrapper.unmount()
    awareness.destroy()
    doc.destroy()
  })
})
