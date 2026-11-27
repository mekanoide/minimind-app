const STORAGE_KEY = 'minimind_device_mode'

export type DeviceMode = 'personal' | 'shared'

/** The stored answer, or null when this device has not answered yet. */
function readStoredMode(): DeviceMode | null {
  if (import.meta.server) return null
  const stored = localStorage.getItem(STORAGE_KEY)
  return stored === 'personal' || stored === 'shared' ? stored : null
}

/**
 * Whether this device is shared with other people (ticket 13).
 *
 * Device-level, not account-level: it applies to every account used on this
 * browser and is stored in localStorage. Unknown means "not answered yet";
 * the logout cleanup treats it as personal until the user answers the prompt.
 */
export function useDeviceMode() {
  const mode = useState<DeviceMode | null>('deviceMode', readStoredMode)

  // The SSR payload always serialises this state as null (localStorage does
  // not exist on the server), so during hydration the initializer above does
  // not run. Re-read the stored answer on the client or every reload would
  // forget it and ask again, treating the device as unanswered.
  if (import.meta.client) {
    const stored = readStoredMode()
    if (stored) mode.value = stored
  }

  const hasAnswered = computed(() => mode.value !== null)
  const isShared = computed(() => mode.value === 'shared')

  function setMode(next: DeviceMode): void {
    mode.value = next
    localStorage.setItem(STORAGE_KEY, next)
  }

  return {
    mode: readonly(mode),
    hasAnswered,
    isShared,
    setMode
  }
}
