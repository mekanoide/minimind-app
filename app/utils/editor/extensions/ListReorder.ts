import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import type { Node, ResolvedPos } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'

/** Lists whose items can be reordered. */
const LIST_TYPES = ['bulletList', 'orderedList', 'taskList']
/** Their item nodes: a `taskList` holds `taskItem`s, the others `listItem`s. */
const LIST_ITEM_TYPES = ['listItem', 'taskItem']

/** Distance the pointer must travel before a press turns into a drag. */
const DRAG_THRESHOLD = 4
/** Grip width and the room left between it and the item. */
const GRIP_WIDTH = 16
const GRIP_INSET = 4
const GRIP_GAP = 4

const GRIP_SVG =
  '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true">' +
  '<circle cx="3" cy="4" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="3" cy="12" r="1.4"/>' +
  '<circle cx="7" cy="4" r="1.4"/><circle cx="7" cy="8" r="1.4"/><circle cx="7" cy="12" r="1.4"/>' +
  '</svg>'

/**
 * A list item together with the list that owns it.
 *
 * `parentPos` identifies the owning list: two items can only be reordered
 * against each other while they share it, so a drag never restructures the
 * document — it only permutes the children of one list.
 */
export interface ListItemRef {
  /** The `listItem` / `taskItem` node. */
  item: Node
  /** Absolute position directly before the item. */
  itemPos: number
  /** The list node holding the item. */
  parent: Node
  /** Absolute position directly before the list (0 when it sits at the top level). */
  parentPos: number
  /** Index of the item among its siblings. */
  index: number
}

/** The list item containing `$pos`, or null when the position is not inside one. */
export function listItemAt($pos: ResolvedPos): ListItemRef | null {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node = $pos.node(depth)
    if (!LIST_ITEM_TYPES.includes(node.type.name)) continue

    const parentDepth = depth - 1
    const parent = $pos.node(parentDepth)
    if (!LIST_TYPES.includes(parent.type.name)) return null

    return {
      item: node,
      itemPos: $pos.before(depth),
      parent,
      parentPos: parentDepth === 0 ? 0 : $pos.before(parentDepth),
      index: $pos.index(parentDepth)
    }
  }
  return null
}

/**
 * Reorder `item` inside its list so it sits before or after `target`.
 *
 * Both must belong to the same list; the item carries its own children, so a
 * parent item moves with the nested list underneath it. Returns null for a
 * no-op or an invalid pair instead of an empty transaction, so the caller never
 * pushes an undo step that changes nothing.
 */
export function buildReorderTransaction(
  state: EditorState,
  item: ListItemRef,
  target: ListItemRef,
  after: boolean
): Transaction | null {
  if (item.parentPos !== target.parentPos) return null
  if (item.index === target.index) return null

  const tr = state.tr
  // Delete first, then map the target through that deletion: both positions
  // live in the same document, and mapping keeps the insert point correct when
  // the item is moved downwards.
  tr.delete(item.itemPos, item.itemPos + item.item.nodeSize)
  const targetPos = tr.mapping.map(target.itemPos)
  const insertPos = after ? targetPos + target.item.nodeSize : targetPos
  tr.insert(insertPos, item.item)

  // Leave the caret in the moved item so typing continues where the drag ended.
  tr.setSelection(TextSelection.near(tr.doc.resolve(insertPos + 1)))
  return tr.docChanged ? tr : null
}

interface DropTarget {
  ref: ListItemRef
  dom: HTMLElement
  after: boolean
}

interface DragState {
  item: ListItemRef
  pointerId: number
  startX: number
  startY: number
  moved: boolean
  target: DropTarget | null
}

/**
 * Drag-to-reorder for list items.
 *
 * A grip follows the list item under the pointer. Dragging it moves that one
 * item with a single transaction (one undo step, one Yjs update), never the
 * whole list, and only within the list it came from.
 */
export const ListReorder = Extension.create({
  name: 'listReorder',
  addProseMirrorPlugins() {
    return [createListReorderPlugin()]
  }
})

function createListReorderPlugin(): Plugin {
  let view: EditorView | null = null
  let grip: HTMLElement | null = null
  let dropLine: HTMLElement | null = null
  let hovered: ListItemRef | null = null
  let drag: DragState | null = null

  /**
   * The current DOM element of an item.
   *
   * Never cached across calls: the editor and the surrounding app re-render
   * their DOM, and a stale element would silently take the drop indicator or
   * the dimming with it.
   */
  function itemDom(ref: ListItemRef): HTMLElement | null {
    const dom = view?.nodeDOM(ref.itemPos)
    return dom instanceof HTMLElement ? dom : null
  }

  /** Place the grip beside `dom`; false when there is no room for it. */
  function place(dom: HTMLElement): boolean {
    if (!grip || !view) return false
    const rect = dom.getBoundingClientRect()
    // Keep the grip inside the editor's own band: if it hung outside, reaching
    // for it would leave the editor, and the pointer path to the grip would
    // close it again.
    const minLeft = view.dom.getBoundingClientRect().left
    const left = Math.max(minLeft, rect.left - GRIP_WIDTH - GRIP_GAP)
    if (left + GRIP_WIDTH > window.innerWidth) return false
    grip.style.left = `${left}px`
    grip.style.top = `${rect.top + GRIP_INSET}px`
    return true
  }

  let hideTimer: number | null = null

  function cancelHide() {
    if (hideTimer === null) return
    clearTimeout(hideTimer)
    hideTimer = null
  }

  /**
   * Hide after a beat. The pointer has to cross the narrow gap between the item
   * and the grip, and that gap is not part of the editor's DOM.
   */
  function scheduleHide() {
    if (!grip || drag) return
    // The pointer sitting on the grip outranks any leave event: ProseMirror
    // reports one when the pointer moves from the editor onto the grip, and
    // sometimes without an event at all.
    if (grip.matches(':hover')) return
    cancelHide()
    hideTimer = window.setTimeout(() => {
      hideTimer = null
      hide()
    }, 150)
  }

  function hide() {
    if (!grip || drag) return
    hovered = null
    grip.style.visibility = 'hidden'
  }

  /** The list item under the pointer, with its rendered element. */
  function itemAtPoint(
    x: number,
    y: number
  ): { ref: ListItemRef; dom: HTMLElement } | null {
    if (!view?.editable) return null
    const coords = view.posAtCoords({ left: x, top: y })
    if (!coords) return null
    const ref = listItemAt(view.state.doc.resolve(coords.pos))
    if (!ref) return null
    const dom = itemDom(ref)
    if (!dom) return null
    return { ref, dom }
  }

  /** Where the dragged item would land, restricted to its own list. */
  function dropTargetAt(
    state: DragState,
    x: number,
    y: number
  ): DropTarget | null {
    const under = itemAtPoint(x, y)
    if (!under) return null
    if (under.ref.parentPos !== state.item.parentPos) return null
    if (under.ref.index === state.item.index) return null
    const rect = under.dom.getBoundingClientRect()
    return {
      ref: under.ref,
      dom: under.dom,
      after: y > rect.top + rect.height / 2
    }
  }

  /**
   * Show the insertion line at the target item's top or bottom edge.
   *
   * It is an overlay outside the editor DOM on purpose: ProseMirror heals any
   * foreign attribute on its own nodes by re-rendering them, so marking items
   * with classes would fight the editor.
   */
  function showDropLine(target: DropTarget | null) {
    if (!dropLine) return
    if (!target) {
      dropLine.style.display = 'none'
      return
    }
    const rect = target.dom.getBoundingClientRect()
    dropLine.style.display = 'block'
    dropLine.style.left = `${rect.left}px`
    dropLine.style.width = `${rect.width}px`
    dropLine.style.top = `${target.after ? rect.bottom : rect.top}px`
  }

  function clearDropIndicator() {
    if (!drag?.target) return
    drag.target = null
    showDropLine(null)
  }

  function stopDrag(commit: boolean) {
    if (!drag) return
    const finished = drag
    const target = finished.target
    drag = null
    cancelHide()
    showDropLine(null)
    window.removeEventListener('keydown', onKeyDown)
    if (grip) {
      delete grip.dataset.dragging
      if (grip.hasPointerCapture?.(finished.pointerId)) {
        grip.releasePointerCapture(finished.pointerId)
      }
      grip.style.visibility = 'hidden'
    }

    if (commit && target && view) {
      const tr = buildReorderTransaction(
        view.state,
        finished.item,
        target.ref,
        target.after
      )
      if (tr) view.dispatch(tr.scrollIntoView())
    }

    // The pointer is still over the document; the next mousemove re-shows the
    // grip on whatever item ends up underneath it.
    hovered = null
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') stopDrag(false)
  }

  function onMouseMove(event: MouseEvent) {
    if (!view || !grip || drag) return
    const under = itemAtPoint(event.clientX, event.clientY)
    if (!under) {
      scheduleHide()
      return
    }
    if (hovered?.itemPos === under.ref.itemPos) {
      cancelHide()
      grip.style.visibility = 'visible'
      return
    }
    if (!place(under.dom)) {
      scheduleHide()
      return
    }
    cancelHide()
    hovered = under.ref
    grip.style.visibility = 'visible'
  }

  /**
   * Leaving the editor for the grip must not close it. ProseMirror can call
   * this handler without an event, so treat a missing one as a real leave.
   */
  function onMouseLeave(event?: MouseEvent) {
    const to = event?.relatedTarget
    if (grip && to instanceof HTMLElement && grip.contains(to)) return
    scheduleHide()
  }

  function onGripEnter() {
    cancelHide()
  }

  function onGripLeave() {
    scheduleHide()
  }

  function onPointerDown(event: PointerEvent) {
    if (!grip || event.button !== 0 || !hovered || drag) return
    event.preventDefault()
    drag = {
      item: hovered,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      target: null
    }
    cancelHide()
    grip.dataset.dragging = 'true'
    grip.setPointerCapture?.(event.pointerId)
    window.addEventListener('keydown', onKeyDown)
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag) return
    if (!drag.moved) {
      const travelled = Math.hypot(
        event.clientX - drag.startX,
        event.clientY - drag.startY
      )
      if (travelled < DRAG_THRESHOLD) return
      drag.moved = true
    }

    const target = dropTargetAt(drag, event.clientX, event.clientY)
    if (
      target?.ref.itemPos === drag.target?.ref.itemPos &&
      target?.after === drag.target?.after
    ) {
      // Same slot: only the geometry may have moved (scroll, reflow).
      showDropLine(target)
      return
    }
    clearDropIndicator()
    if (!target) return
    drag.target = target
    showDropLine(target)
  }

  function onPointerUp() {
    stopDrag(true)
  }

  function onPointerCancel() {
    stopDrag(false)
  }

  /** Keep the grip glued to its item while the page scrolls. */
  function onScroll() {
    if (drag || !hovered) return
    const dom = itemDom(hovered)
    if (!dom || !place(dom)) hide()
  }

  return new Plugin({
    key: new PluginKey('listReorder'),
    props: {
      handleDOMEvents: {
        mousemove: (_view, event) => {
          onMouseMove(event)
          return false
        },
        mouseleave: (_view, event) => {
          onMouseLeave(event)
          return false
        }
      }
    },
    view: (editorView) => {
      view = editorView
      const element = document.createElement('div')
      element.className = 'list-drag-handle'
      // Kept as a sibling of the grip: an overlay line has to live outside the
      // editor DOM, which ProseMirror owns and keeps re-rendering.
      const line = document.createElement('div')
      line.className = 'list-drop-line'
      line.style.display = 'none'
      document.body.append(line)
      dropLine = line
      element.setAttribute('aria-hidden', 'true')
      element.innerHTML = GRIP_SVG
      element.style.position = 'fixed'
      element.style.visibility = 'hidden'
      document.body.append(element)
      grip = element

      element.addEventListener('pointerdown', onPointerDown)
      element.addEventListener('pointermove', onPointerMove)
      element.addEventListener('pointerup', onPointerUp)
      element.addEventListener('pointercancel', onPointerCancel)
      element.addEventListener('pointerenter', onGripEnter)
      element.addEventListener('pointerleave', onGripLeave)
      window.addEventListener('scroll', onScroll, { passive: true, capture: true })

      return {
        update: (_view, prevState) => {
          // Hover state points at positions; drop it when the document changes
          // underneath (remote edits, undo) rather than risk a stale position.
          if (!drag && !editorView.state.doc.eq(prevState.doc)) hide()
        },
        destroy: () => {
          stopDrag(false)
          element.removeEventListener('pointerdown', onPointerDown)
          element.removeEventListener('pointermove', onPointerMove)
          element.removeEventListener('pointerup', onPointerUp)
          element.removeEventListener('pointercancel', onPointerCancel)
          element.removeEventListener('pointerenter', onGripEnter)
          element.removeEventListener('pointerleave', onGripLeave)
          cancelHide()
          window.removeEventListener('scroll', onScroll, { capture: true })
          element.remove()
          line.remove()
          grip = null
          dropLine = null
          view = null
        }
      }
    }
  })
}
