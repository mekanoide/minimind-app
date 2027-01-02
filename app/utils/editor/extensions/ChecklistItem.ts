import { getRenderedAttributes } from '@tiptap/core'
import type { Editor, NodeViewRendererProps } from '@tiptap/core'
import { TaskItem } from '@tiptap/extension-list'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, TextSelection } from '@tiptap/pm/state'

/**
 * Hides the checkbox label visually while keeping it in the accessibility tree.
 */
const VISUALLY_HIDDEN_STYLE =
  'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0'

function isBlankTaskItem(node: ProseMirrorNode): boolean {
  if (node.childCount !== 1) return false
  const child = node.firstChild
  return child?.isTextblock === true && child.content.size === 0
}

/**
 * Deletes an empty checklist item instead of lifting it out of its list.
 *
 * ProseMirror's default list backspace (and `ListKeymap`) lifts an empty item
 * into a paragraph, which splits the task list and leaves blank lines behind —
 * on the last item it looks like Backspace added a line. Deleting the item
 * keeps the list together and leaves the caret on the adjacent item.
 *
 * A nested item outdents first, like a regular list; a lone item turns back
 * into a paragraph so the checklist can be exited.
 */
function deleteEmptyTaskItem(editor: Editor): boolean {
  if (!editor.isEditable) return false

  const { state } = editor
  const { selection } = state
  if (!selection.empty) return false

  const { $from } = selection
  if ($from.parentOffset !== 0) return false

  let itemDepth = $from.depth
  while (itemDepth > 0 && $from.node(itemDepth).type.name !== 'taskItem') {
    itemDepth -= 1
  }
  if (itemDepth === 0) return false
  if ($from.depth !== itemDepth + 1) return false
  if ($from.index(itemDepth) !== 0) return false

  const item = $from.node(itemDepth)
  if (!isBlankTaskItem(item)) return false

  const listDepth = itemDepth - 1
  const listNode = $from.node(listDepth)
  if (listNode.type.name !== 'taskList') return false

  // Nested checklists outdent on the first Backspace and disappear on the next.
  const listParentDepth = listDepth - 1
  if (listParentDepth > 0 && $from.node(listParentDepth).type.name === 'taskItem') {
    return editor.commands.liftListItem('taskItem')
  }

  const itemPos = $from.before(itemDepth)
  const listPos = $from.before(listDepth)
  const itemIndex = $from.index(listDepth)

  if (listNode.childCount === 1) {
    const paragraph = state.schema.nodes.paragraph
    if (!paragraph) return false
    const tr = state.tr.replaceWith(
      listPos,
      listPos + listNode.nodeSize,
      paragraph.create()
    )
    tr.setSelection(TextSelection.create(tr.doc, listPos + 1))
    editor.view.dispatch(tr.scrollIntoView())
    return true
  }

  const tr = state.tr.delete(itemPos, itemPos + item.nodeSize)
  const caret =
    itemIndex > 0
      ? TextSelection.near(tr.doc.resolve(itemPos - 1), -1)
      : TextSelection.near(tr.doc.resolve(itemPos + 1), 1)
  tr.setSelection(caret)
  editor.view.dispatch(tr.scrollIntoView())
  return true
}

export const ChecklistItem = TaskItem.extend({
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Backspace: () => deleteEmptyTaskItem(this.editor),
      'Mod-Backspace': () => deleteEmptyTaskItem(this.editor)
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            // Android soft keyboards report Backspace as keyCode 229 and only
            // announce the deletion through `beforeinput`, so the Backspace
            // shortcut never runs. Handle the intent here before the browser
            // lifts the empty item into a paragraph and adds a blank line.
            beforeinput: (_view, event) => {
              const inputEvent = event as InputEvent
              if (inputEvent.inputType !== 'deleteContentBackward') return false
              if (!deleteEmptyTaskItem(this.editor)) return false
              inputEvent.preventDefault()
              return true
            }
          }
        }
      })
    ]
  },

  addNodeView() {
    const onReadOnlyChecked = this.options.onReadOnlyChecked
    const checkboxLabel = this.options.a11y?.checkboxLabel

    return ({ node, HTMLAttributes, getPos, editor }: NodeViewRendererProps) => {
      let currentNode = node

      const listItem = document.createElement('li')
      const checkboxWrapper = document.createElement('label')
      const checkboxStyler = document.createElement('span')
      const checkbox = document.createElement('input')
      const content = document.createElement('div')

      checkboxStyler.style.cssText = VISUALLY_HIDDEN_STYLE

      const updateA11Y = (targetNode: ProseMirrorNode) => {
        const label =
          checkboxLabel?.(targetNode, Boolean(targetNode.attrs.checked)) ||
          `Task item checkbox for ${targetNode.textContent || 'empty task item'}`
        checkbox.setAttribute('aria-label', label)
        checkboxStyler.textContent = label
      }

      updateA11Y(node)

      checkboxWrapper.contentEditable = 'false'
      checkbox.type = 'checkbox'

      // Keep the editor's focus and selection untouched: focusing it here would
      // reopen the keyboard and make mobile browsers scroll back to the caret.
      const preventFocus = (event: Event) => {
        event.preventDefault()
      }

      checkboxWrapper.addEventListener('pointerdown', preventFocus)
      checkboxWrapper.addEventListener('mousedown', preventFocus)

      const syncCheckbox = (targetNode: ProseMirrorNode) => {
        listItem.dataset.checked = String(Boolean(targetNode.attrs.checked))
        checkbox.checked = Boolean(targetNode.attrs.checked)
        updateA11Y(targetNode)
      }

      const handleChange = () => {
        const currentChecked = Boolean(currentNode.attrs.checked)
        const nextChecked = !currentChecked

        if (!editor.isEditable) {
          if (!onReadOnlyChecked?.(currentNode, nextChecked)) {
            checkbox.checked = currentChecked
          }
          return
        }

        const pos = getPos()
        if (typeof pos !== 'number') {
          checkbox.checked = currentChecked
          return
        }

        const targetNode = editor.state.doc.nodeAt(pos)
        if (!targetNode || targetNode.type !== currentNode.type) {
          checkbox.checked = currentChecked
          return
        }

        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, {
            ...targetNode.attrs,
            checked: !targetNode.attrs.checked
          })
        )
      }

      checkbox.addEventListener('change', handleChange)

      Object.entries(this.options.HTMLAttributes).forEach(([key, value]) => {
        listItem.setAttribute(key, value)
      })
      syncCheckbox(node)
      checkboxWrapper.append(checkbox, checkboxStyler)
      listItem.append(checkboxWrapper, content)
      Object.entries(HTMLAttributes).forEach(([key, value]) => {
        listItem.setAttribute(key, value)
      })
      let previousAttributeKeys = new Set(Object.keys(HTMLAttributes))

      return {
        dom: listItem,
        contentDOM: content,
        update: (updatedNode: ProseMirrorNode) => {
          if (updatedNode.type !== node.type) return false
          currentNode = updatedNode
          listItem.dataset.checked = String(Boolean(updatedNode.attrs.checked))
          checkbox.checked = Boolean(updatedNode.attrs.checked)
          updateA11Y(updatedNode)

          const newHTMLAttributes = getRenderedAttributes(
            updatedNode,
            editor.extensionManager.attributes
          )
          const newKeys = new Set(Object.keys(newHTMLAttributes))
          previousAttributeKeys.forEach((key) => {
            if (newKeys.has(key)) return
            if (key in this.options.HTMLAttributes) {
              listItem.setAttribute(key, this.options.HTMLAttributes[key])
            } else {
              listItem.removeAttribute(key)
            }
          })
          Object.entries(newHTMLAttributes).forEach(([key, value]) => {
            if (value === null || value === undefined) {
              if (key in this.options.HTMLAttributes) {
                listItem.setAttribute(key, this.options.HTMLAttributes[key])
              } else {
                listItem.removeAttribute(key)
              }
            } else {
              listItem.setAttribute(key, String(value))
            }
          })
          previousAttributeKeys = newKeys
          return true
        },
        // ProseMirror must not turn a checkbox tap into a selection change.
        stopEvent: (event: Event) =>
          event.target instanceof Node && checkboxWrapper.contains(event.target)
      }
    }
  }
})
