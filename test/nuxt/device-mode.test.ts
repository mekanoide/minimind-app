import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { useState } from '#imports'
import { useDeviceMode } from '../../app/composables/useDeviceMode'
import type { DeviceMode } from '../../app/composables/useDeviceMode'

beforeEach(() => {
  localStorage.clear()
  // Reproduce the hydrated state: SSR serialises the answer as null and the
  // composable's initializer only runs when the key is absent.
  useState<DeviceMode | null>('deviceMode').value = null
})

describe('useDeviceMode', () => {
  it('restores the stored answer when the hydrated state is null', () => {
    localStorage.setItem('minimind_device_mode', 'shared')

    const { mode, hasAnswered, isShared } = useDeviceMode()

    expect(mode.value).toBe('shared')
    expect(hasAnswered.value).toBe(true)
    expect(isShared.value).toBe(true)
  })

  it('stays unanswered when nothing is stored', () => {
    const { mode, hasAnswered } = useDeviceMode()

    expect(mode.value).toBeNull()
    expect(hasAnswered.value).toBe(false)
  })
})
