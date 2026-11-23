import { mergeAttributes, Node } from '@tiptap/core'
import type { NodeViewRendererProps } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { fenceForMermaid, findMermaidFenceStart, parseMermaidFence } from '../../mermaid-fence'
import { renderMermaid } from '../../mermaid'

export interface MermaidBlockOptions {
  /** Called when the rendered diagram is clicked, so the host can edit it. */
  onClick?: (node: ProseMirrorNode, pos: number) => void
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mermaidBlock: {
      /** Inserts a diagram at `pos`, or at the cursor when omitted. */
      insertMermaid: (options: { code: string; pos?: number }) => ReturnType
      /** Replaces the code of the diagram at `pos`. */
      updateMermaid: (options: { code: string; pos?: number }) => ReturnType
    }
  }
}

/**
 * A Mermaid diagram, stored as the source of a ```` ```mermaid ```` fence.
 *
 * The node is atomic and stores no rendered output: the SVG is rebuilt from
 * `code` on every mount and on every theme change, so nothing stale is ever
 * written back to Markdown or to the collaborative document.
 */
export const MermaidBlock = Node.create<MermaidBlockOptions>({
  name: 'mermaidBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addOptions() {
    return { onClick: undefined }
  },

  addAttributes() {
    return {
      code: {
        default: '',
        parseHTML: element => element.getAttribute('data-code') ?? '',
        renderHTML: attributes => ({ 'data-code': String(attributes.code ?? '') })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mermaid"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'mermaid' })]
  },

  parseMarkdown: token => ({
    type: 'mermaidBlock',
    attrs: { code: token.code }
  }),

  renderMarkdown: node => {
    const code = String(node.attrs?.code ?? '')
    const fence = fenceForMermaid(code)
    return `${fence}mermaid\n${code}\n${fence}`
  },

  markdownTokenizer: {
    name: 'mermaidBlock',
    level: 'block',
    start: findMermaidFenceStart,
    tokenize: (src: string) => {
      const match = parseMermaidFence(src)
      if (!match) return
      return { type: 'mermaidBlock', raw: match.raw, code: match.code }
    }
  },

  addCommands() {
    return {
      insertMermaid:
        options =>
        ({ commands, editor }) =>
          commands.insertContentAt(options.pos ?? editor.state.selection.from, {
            type: this.name,
            attrs: { code: options.code }
          }),
      updateMermaid:
        options =>
        ({ editor, tr }) => {
          const target = options.pos ?? editor.state.selection.$from.pos
          const node = editor.state.doc.nodeAt(target)
          if (!node || node.type.name !== this.name) return false
          tr.setNodeMarkup(target, this.type, { ...node.attrs, code: options.code })
          return true
        }
    }
  },

  addNodeView() {
    const onClick = this.options.onClick

    return ({ node, getPos }: NodeViewRendererProps) => {
      const dom = document.createElement('div')
      dom.className = 'mermaid-block'
      dom.dataset.type = 'mermaid'
      dom.contentEditable = 'false'

      const canvas = document.createElement('div')
      canvas.className = 'mermaid-block__canvas'
      dom.appendChild(canvas)

      let currentNode = node
      // Bumped on every render request and on teardown: a slow render that
      // resolves after a newer one (or after removal) must not touch the DOM.
      let generation = 0

      async function render(): Promise<void> {
        const current = ++generation
        const code = String(currentNode.attrs.code ?? '')
        canvas.textContent = '…'
        try {
          const svg = await renderMermaid(code)
          if (current !== generation) return
          canvas.innerHTML = svg
        } catch {
          if (current !== generation) return
          const pre = document.createElement('pre')
          pre.className = 'mermaid-block__error'
          pre.textContent = code
          canvas.replaceChildren(pre)
        }
      }

      function handleClick(event: MouseEvent): void {
        event.preventDefault()
        event.stopPropagation()
        const pos = getPos()
        if (typeof pos !== 'number') return
        onClick?.(currentNode, pos)
      }

      dom.addEventListener('click', handleClick)

      // Mermaid bakes the palette into the SVG, so a theme switch needs a new
      // render. Watching `<html class>` covers both the toggle and the initial
      // dark preference.
      const themeObserver = new MutationObserver(() => void render())
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class']
      })

      void render()

      return {
        dom,
        update(updated: ProseMirrorNode) {
          if (updated.type !== node.type) return false
          const codeChanged = String(updated.attrs.code ?? '') !== String(currentNode.attrs.code ?? '')
          currentNode = updated
          if (codeChanged) void render()
          return true
        },
        destroy() {
          generation += 1
          dom.removeEventListener('click', handleClick)
          themeObserver.disconnect()
        }
      }
    }
  }
})
