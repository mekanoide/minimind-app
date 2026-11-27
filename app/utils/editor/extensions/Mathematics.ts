import { InputRule } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import { findInlineMath, findInlineMathAtEnd, parseBlockMath, renderMathHtml } from '../../math'

/**
 * Inline formula (`$latex$`).
 *
 * The stock extension only speaks `$$latex$$` and `$$$latex$$$`; both the
 * input rule and the Markdown tokenizer are replaced here so the syntax the
 * editor writes back (`$latex$`, see the node's `renderMarkdown`) is the
 * syntax it reads. Everything else — the `latex` attribute, the KaTeX node
 * view, the `insertInlineMath`/`updateInlineMath`/`deleteInlineMath`
 * commands — is inherited.
 */
export const SafeInlineMath = InlineMath.extend({
  addInputRules() {
    return [
      new InputRule({
        // `find` runs against the whole textblock: the formula that must
        // convert is the one ending at the cursor, not the first on the line.
        find: text => {
          const match = findInlineMathAtEnd(text)
          return match
            ? { index: match.index, text: match.text, data: { latex: match.latex } }
            : null
        },
        handler: ({ state, range, match }) => {
          const latex = match.data?.latex
          if (typeof latex !== 'string') return null
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex }))
        }
      })
    ]
  },
  markdownTokenizer: {
    name: 'inlineMath',
    level: 'inline',
    start: (src: string) => src.indexOf('$'),
    tokenize: (src: string) => {
      // marked calls the tokenizer at every inline position; only the one that
      // starts on the opening `$` can produce a token.
      const match = findInlineMath(src)
      if (!match || match.index !== 0) return
      return { type: 'inlineMath', raw: match.text, latex: match.latex }
    }
  }
})

/**
 * Block formula. The stock extension writes `$$latex$$` as three lines but
 * only accepts it on a single line; the tokenizer here accepts the multi-line
 * form (and refuses a block whose closing dollars share their line), so what
 * `renderMarkdown` writes parses back to the same node.
 */
export const SafeBlockMath = BlockMath.extend({
  /*
   * The stock node view hands the raw source to KaTeX, which reads a line
   * break as whitespace: a formula typed on several lines rendered on one.
   * `renderMathHtml` turns those breaks into rows, and the renderer is the one
   * the journal and the dialog preview already use.
   */
  addNodeView() {
    return ({ node, getPos }) => {
      const wrapper = document.createElement('div')
      wrapper.className = 'tiptap-mathematics-render'
      if (this.editor.isEditable) wrapper.classList.add('tiptap-mathematics-render--editable')
      wrapper.dataset.type = 'block-math'
      wrapper.setAttribute('data-latex', String(node.attrs.latex ?? ''))
      wrapper.innerHTML = renderMathHtml(String(node.attrs.latex ?? ''), true)

      const handleClick = (event: MouseEvent): void => {
        event.preventDefault()
        event.stopPropagation()
        const pos = getPos()
        if (pos == null) return
        this.options.onClick?.(node, pos)
      }
      if (this.options.onClick) wrapper.addEventListener('click', handleClick)
      return {
        dom: wrapper,
        destroy() {
          wrapper.removeEventListener('click', handleClick)
        }
      }
    }
  },
  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$([^\n$]+)\$\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1]?.trim()
          if (!latex) return null

          const { $from } = state.selection
          // A block node cannot replace an inline range inside a paragraph: it
          // has to take the paragraph's place, and only when the formula is the
          // paragraph's whole text.
          if (range.from !== $from.start() || range.to !== $from.end()) return null
          const node = this.type.create({ latex })
          const from = $from.before()
          const tr = state.tr.replaceWith(from, $from.after(), node)
          // ProseMirror maps the caret onto the new block (a node selection),
          // and the next keystroke on a node selection replaces — deletes — it.
          // A paragraph after the block gives the caret somewhere to live.
          tr.insert(from + node.nodeSize, state.schema.nodes.paragraph!.create())
          tr.setSelection(TextSelection.near(tr.doc.resolve(from + node.nodeSize + 1), 1))
        }
      })
    ]
  },
  markdownTokenizer: {
    name: 'blockMath',
    level: 'block',
    start: (src: string) => {
      const index = src.indexOf('\n$$')
      return index === -1 ? -1 : index + 1
    },
    tokenize: (src: string) => {
      const match = parseBlockMath(src)
      if (!match) return
      return { type: 'blockMath', raw: match.raw, latex: match.latex }
    }
  }
})
