import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { canUsePersistentStorage } from '../../app/utils/storage'

function fakeWindow(localStorage: Partial<Storage>, hasIndexedDb = true) {
  vi.stubGlobal('window', {
    localStorage,
    ...(hasIndexedDb ? { indexedDB: {} } : {})
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('canUsePersistentStorage', () => {
  it('is true when localStorage can write and read back', () => {
    const store = new Map<string, string>()
    fakeWindow({
      setItem: (key: string, value: string) => store.set(key, value),
      getItem: (key: string) => store.get(key) ?? null,
      removeItem: (key: string) => store.delete(key)
    } as Partial<Storage>)

    expect(canUsePersistentStorage()).toBe(true)
  })

  it('is false when the browser blocks localStorage', () => {
    fakeWindow({
      setItem: () => {
        throw new DOMException('Blocked', 'SecurityError')
      }
    } as Partial<Storage>)

    expect(canUsePersistentStorage()).toBe(false)
  })

  it('is false when writes are dropped on read back', () => {
    fakeWindow({
      setItem: () => {},
      getItem: () => null,
      removeItem: () => {}
    } as Partial<Storage>)

    expect(canUsePersistentStorage()).toBe(false)
  })

  it('is false without IndexedDB', () => {
    const store = new Map<string, string>()
    fakeWindow(
      {
        setItem: (key: string, value: string) => store.set(key, value),
        getItem: (key: string) => store.get(key) ?? null,
        removeItem: (key: string) => store.delete(key)
      } as Partial<Storage>,
      false
    )

    expect(canUsePersistentStorage()).toBe(false)
  })
})
