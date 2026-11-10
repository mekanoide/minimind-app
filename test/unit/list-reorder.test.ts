import { describe, expect, it } from 'vite-plus/test'
import { getSchema } from '@tiptap/core'
import { EditorState } from '@tiptap/pm/state'
import type { Node } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import {
  buildReorderTransaction,
  listItemAt
} from '../../app/utils/editor/extensions/ListReorder'
import type { ListItemRef } from '../../app/utils/editor/extensions/ListReorder'

const schema = getSchema([
  StarterKit,
  TaskList,
  TaskItem.configure({ nested: true })
])

function stateOf(content: unknown[]): EditorState {
  return EditorState.create({
    schema,
    doc: schema.nodeFromJSON({ type: 'doc', content })
  })
}

function paragraph(text: string) {
  return { type: 'paragraph', content: [{ type: 'text', text }] }
}

function bulletList(items: unknown[]) {
  return { type: 'bulletList', content: items }
}

function listItem(text: string, extra: unknown[] = []) {
  return { type: 'listItem', content: [paragraph(text), ...extra] }
}

/** The items of the first list of `listType`, in document order. */
function itemsOf(state: EditorState, listType = 'bulletList'): ListItemRef[] {
  let listPos = -1
  state.doc.descendants((node, pos) => {
    if (listPos === -1 && node.type.name === listType) listPos = pos
  })
  if (listPos === -1) return []

  const list = state.doc.nodeAt(listPos)
  if (!list) return []

  const refs: ListItemRef[] = []
  let childPos = listPos + 1
  for (let index = 0; index < list.childCount; index += 1) {
    const child = list.child(index)
    const ref = listItemAt(state.doc.resolve(childPos + 1))
    if (ref) refs.push(ref)
    childPos += child.nodeSize
  }
  return refs
}

/** Text of every item of the document's first list, in order. */
function texts(doc: Node): string[] {
  const out: string[] = []
  doc.firstChild?.forEach((item) => {
    out.push(item.firstChild?.textContent ?? '')
  })
  return out
}

describe('reordering list items', () => {
  it('moves an item down and keeps the caret inside it', () => {
    const state = stateOf([bulletList([listItem('a'), listItem('b'), listItem('c')])])
    const [a, , c] = itemsOf(state)

    const tr = buildReorderTransaction(state, a!, c!, true)

    expect(tr).not.toBeNull()
    expect(texts(tr!.doc)).toEqual(['b', 'c', 'a'])
    expect(tr!.selection.$from.parent.textContent).toBe('a')
  })

  it('moves an item up', () => {
    const state = stateOf([bulletList([listItem('a'), listItem('b'), listItem('c')])])
    const [a, , c] = itemsOf(state)

    const tr = buildReorderTransaction(state, c!, a!, false)

    expect(texts(tr!.doc)).toEqual(['c', 'a', 'b'])
  })

  it('carries the nested list of a moved parent item', () => {
    const state = stateOf([
      bulletList([
        listItem('a'),
        listItem('b', [bulletList([listItem('b1'), listItem('b2')])])
      ])
    ])
    const [a, b] = itemsOf(state)

    const tr = buildReorderTransaction(state, b!, a!, false)

    const moved = tr!.doc.firstChild?.child(0)
    expect(moved?.firstChild?.textContent).toBe('b')
    expect(moved?.childCount).toBe(2)
    expect(moved?.child(1).type.name).toBe('bulletList')
    expect(moved?.child(1).textContent).toBe('b1b2')
  })

  it('refuses to move an item into another list', () => {
    const state = stateOf([
      bulletList([listItem('a'), listItem('b')]),
      bulletList([listItem('c'), listItem('d')])
    ])
    const first = itemsOf(state)
    expect(first).toHaveLength(2)

    // An item from the second list shares no parent with the first list.
    const secondListPos = state.doc.firstChild!.nodeSize + 1
    const foreign = listItemAt(state.doc.resolve(secondListPos + 1))
    expect(foreign).not.toBeNull()
    expect(
      buildReorderTransaction(state, first[0]!, foreign!, false)
    ).toBeNull()
  })

  it('returns null when the target is the item itself', () => {
    const state = stateOf([bulletList([listItem('a'), listItem('b')])])
    const [a] = itemsOf(state)

    expect(buildReorderTransaction(state, a!, a!, true)).toBeNull()
  })

  it('keeps the checked attribute of a task item', () => {
    const state = stateOf([
      {
        type: 'taskList',
        content: [
          { type: 'taskItem', attrs: { checked: false }, content: [paragraph('open')] },
          { type: 'taskItem', attrs: { checked: true }, content: [paragraph('done')] }
        ]
      }
    ])
    const items = itemsOf(state, 'taskList')

    const tr = buildReorderTransaction(state, items[1]!, items[0]!, false)

    const first = tr!.doc.firstChild?.child(0)
    expect(first?.type.name).toBe('taskItem')
    expect(first?.attrs.checked).toBe(true)
    expect(first?.textContent).toBe('done')
  })

  it('finds no item outside a list', () => {
    const state = stateOf([paragraph('suelto')])

    expect(listItemAt(state.doc.resolve(1))).toBeNull()
  })
})
