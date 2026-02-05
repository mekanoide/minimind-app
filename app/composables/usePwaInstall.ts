import { ref, onMounted, onUnmounted } from 'vue'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * Composable to handle PWA installation
 * Detects when the app can be installed and provides methods to trigger installation
 */
export function usePwaInstall() {
  const canInstall = ref(false)
  const isInstalled = ref(false)
  const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)

  /**
   * Check if the app is already installed
   */
  function checkIfInstalled() {
    // Check if running in standalone mode (already installed)
    if (window.matchMedia('(display-mode: standalone)').matches) {
      isInstalled.value = true
      return true
    }

    // Check for iOS standalone mode
    if ('standalone' in window.navigator) {
      if (window.navigator.standalone === true) {
        isInstalled.value = true
        return true
      }
    }

    return false
  }

  /**
   * Handle the beforeinstallprompt event
   */
  function handleBeforeInstallPrompt(e: Event) {
    // Prevent the mini-infobar from appearing on mobile
    e.preventDefault()

    // Stash the event so it can be triggered later
    deferredPrompt.value = e as BeforeInstallPromptEvent

    // Update UI to show install button
    canInstall.value = true
  }

  /**
   * Trigger the installation prompt
   */
  async function installApp(): Promise<boolean> {
    if (!deferredPrompt.value) {
      console.warn('Install prompt not available')
      return false
    }

    // Show the install prompt
    await deferredPrompt.value.prompt()

    // Wait for the user to respond to the prompt
    const { outcome } = await deferredPrompt.value.userChoice

    // Clear the deferred prompt
    deferredPrompt.value = null
    canInstall.value = false

    return outcome === 'accepted'
  }

  /**
   * Handle app installed event
   */
  function handleAppInstalled() {
    isInstalled.value = true
    canInstall.value = false
    deferredPrompt.value = null
  }

  onMounted(() => {
    // Check if already installed
    isInstalled.value = checkIfInstalled()

    // Listen for the beforeinstallprompt event
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)

    // Listen for the appinstalled event
    window.addEventListener('appinstalled', handleAppInstalled)
  })

  onUnmounted(() => {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.removeEventListener('appinstalled', handleAppInstalled)
  })

  return {
    canInstall,
    isInstalled,
    deferredPrompt,
    installApp
  }
}
