import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent, h, nextTick } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { useClipboardCopy } from '../../app/composables/useClipboardCopy'
import { useUndoableDeleteToast } from '../../app/composables/useUndoableDeleteToast'
import { useVisualViewportBottom } from '../../app/composables/useVisualViewportBottom'

const hoisted = vi.hoisted(() => ({
  add: vi.fn(() => ({ id: 'toast-1' })),
  remove: vi.fn(),
  writeText: vi.fn()
}))

mockNuxtImport('useToast', () => () => ({
  add: hoisted.add,
  remove: hoisted.remove
}))
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))

beforeEach(() => {
  hoisted.add.mockClear()
  hoisted.remove.mockClear()
  hoisted.writeText.mockReset()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: hoisted.writeText }
  })
})

describe('useClipboardCopy', () => {
  it('copies text and shows the success toast', async () => {
    hoisted.writeText.mockResolvedValue(undefined)
    const { copy } = useClipboardCopy()

    await expect(
      copy('secret', { successTitle: 'copied' })
    ).resolves.toBe(true)

    expect(hoisted.writeText).toHaveBeenCalledWith('secret')
    expect(hoisted.add).toHaveBeenCalledWith({
      title: 'copied',
      icon: 'i-iconoven-check'
    })
  })

  it('shows the error toast when one is configured', async () => {
    hoisted.writeText.mockRejectedValue(new Error('denied'))
    const { copy } = useClipboardCopy()

    await expect(
      copy('secret', { successTitle: 'copied', errorTitle: 'failed' })
    ).resolves.toBe(false)

    expect(hoisted.add).toHaveBeenCalledWith({
      title: 'failed',
      icon: 'i-iconoven-alert-triangle'
    })
  })

  it('propagates the rejection when no error toast is configured', async () => {
    hoisted.writeText.mockRejectedValue(new Error('denied'))
    const { copy } = useClipboardCopy()

    await expect(copy('secret', { successTitle: 'copied' })).rejects.toThrow(
      'denied'
    )
    expect(hoisted.add).not.toHaveBeenCalled()
  })
})

describe('useUndoableDeleteToast', () => {
  it('restores on undo and dismisses its own toast', async () => {
    const restore = vi.fn(async () => {})
    const { showUndoableDelete } = useUndoableDeleteToast()

    showUndoableDelete('deleted', restore)

    const config = hoisted.add.mock.calls[0]![0] as {
      title: string
      icon: string
      duration: number
      actions: Array<{ label: string; size: string; onClick: () => Promise<void> }>
    }
    expect(config).toMatchObject({
      title: 'deleted',
      icon: 'i-iconoven-trash',
      duration: 5000
    })
    expect(config.actions[0]).toMatchObject({ label: 'undo', size: 'md' })

    await config.actions[0]!.onClick()

    expect(restore).toHaveBeenCalledTimes(1)
    expect(hoisted.remove).toHaveBeenCalledWith('toast-1')
  })
})

describe('useVisualViewportBottom', () => {
  it('tracks the keyboard offset and removes its listeners on unmount', async () => {
    const listeners = new Map<string, Set<() => void>>()
    const viewport = {
      height: 700,
      offsetTop: 0,
      addEventListener: vi.fn((type: string, callback: () => void) => {
        const set = listeners.get(type) ?? new Set()
        set.add(callback)
        listeners.set(type, set)
      }),
      removeEventListener: vi.fn((type: string, callback: () => void) => {
        listeners.get(type)?.delete(callback)
      })
    }
    const originalViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    const originalHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight')
    let layoutHeight = 800
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: viewport
    })
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => layoutHeight
    })

    try {
      const TestComponent = defineComponent({
        setup() {
          const bottom = useVisualViewportBottom()
          return () => h('div', String(bottom.value))
        }
      })
      const wrapper = await mountSuspended(TestComponent)
      expect(wrapper.text()).toBe('100')

      viewport.height = 500
      for (const callback of listeners.get('resize') ?? []) callback()
      await nextTick()
      expect(wrapper.text()).toBe('300')

      // `resizes-content` shrinks the layout viewport after the visual viewport:
      // the window resize must clear the keyboard offset already accounted for.
      layoutHeight = 500
      window.dispatchEvent(new Event('resize'))
      await nextTick()
      expect(wrapper.text()).toBe('0')

      wrapper.unmount()
      expect(viewport.removeEventListener).toHaveBeenCalled()
    } finally {
      if (originalViewport) {
        Object.defineProperty(window, 'visualViewport', originalViewport)
      } else {
        Reflect.deleteProperty(window, 'visualViewport')
      }
      if (originalHeight) {
        Object.defineProperty(window, 'innerHeight', originalHeight)
      }
    }
  })
})
