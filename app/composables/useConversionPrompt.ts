/**
 * Shared state for the seed → email + OTP account conversion prompt.
 *
 * The prompt auto-opens once per session for seed accounts and can be opened
 * manually from Settings. State is shared through `useState` so the dialog
 * mounted in the default layout and the Settings entry stay in sync.
 */
export function useConversionPrompt() {
  const isOpen = useState('account-conversion-open', () => false)
  const needsConversion = useState(
    'account-conversion-needed',
    () => false
  )
  const prompted = useState('account-conversion-prompted', () => false)

  const user = useSupabaseUser()
  const auth = useAuth()

  async function refresh(): Promise<boolean> {
    try {
      needsConversion.value = user.value ? await auth.isSeedAccount() : false
    } catch (error) {
      console.error('[account-conversion] Could not check account type:', error)
      needsConversion.value = false
    }
    return needsConversion.value
  }

  async function maybePrompt(): Promise<void> {
    if (prompted.value || !user.value) return
    prompted.value = true
    if (await refresh()) isOpen.value = true
  }

  function open(): void {
    isOpen.value = true
  }

  function close(): void {
    isOpen.value = false
  }

  return {
    isOpen,
    needsConversion,
    refresh,
    maybePrompt,
    open,
    close
  }
}
