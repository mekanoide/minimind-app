import { describe, it, expect } from 'vite-plus/test'
import { tryCatch } from '../../app/utils/result'

describe('tryCatch', () => {
  it('returns ok:true with the resolved value', async () => {
    const fn = () => Promise.resolve(42)
    const result = await tryCatch(fn)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toBe(42)
    }
  })

  it('returns ok:false with an Error when the promise rejects', async () => {
    const fn = () => Promise.reject(new Error('something went wrong'))
    const result = await tryCatch(fn)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(Error)
      expect(result.error.message).toBe('something went wrong')
    }
  })

  it('wraps non-Error rejections in an Error instance', async () => {
    // Edge case: the caller throws a plain string instead of an Error object
    const fn = () => Promise.reject('raw string error')
    const result = await tryCatch(fn)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(Error)
      expect(result.error.message).toBe('raw string error')
    }
  })

  it('works with complex object values', async () => {
    const fn = () => Promise.resolve({ id: 'abc', count: 3 })
    const result = await tryCatch(fn)

    expect(result.ok).toBe(true)
    if (result.ok) {
      // toEqual() does a deep equality check — required for objects
      expect(result.value).toEqual({ id: 'abc', count: 3 })
    }
  })
})
