<script setup lang="ts">
import { useSpacesStore } from './stores/spaces'
import { ensureAccountDatabase } from './composables/useAccountDatabase'
import type { Locale } from '@nuxt/ui'

const { locales, locale, setLocale } = useI18n()
const route = useRoute()

const appStore = useAppStore()
const spacesStore = useSpacesStore()
const currentSpace = computed(() => spacesStore.currentSpace)

/**
 * Public and account-flow pages own the whole screen: the welcome sheet asks
 * the user to choose offline or sync before they can act, which makes no sense
 * when they followed a share link or are signing in to accept it.
 */
const PUBLIC_FLOW_PATHS = new Set([
  '/auth',
  '/join',
  '/privacy',
  '/terms',
  '/sponsor'
])
const showOnboarding = computed(() => {
  const path = route.path.replace(/\/+$/, '') || '/'
  return appStore.isOnBoardingActive && !PUBLIC_FLOW_PATHS.has(path)
})
const user = useSupabaseUser()
const { start: startSharingRealtime, stop: stopSharingRealtime } = useSharingRealtime()
const {
  start: startContentSync,
  stop: stopContentSync,
  syncAll: syncSpaceContent,
  isBootstrapping
} = useSpaceContentSync()
const {
  start: startSubscription,
  stop: stopSubscription,
  refresh: refreshSubscription
} = useSubscription()
const { active: authFlowActive } = useAuthFlow()

// The shell owns the runtime lifecycle: the init plugin has already prepared
// the account database and Spaces, so a session only starts/stops the sync
// channels. A session that appears later gets its database switched first.
async function startSession(): Promise<void> {
  if (!user.value || authFlowActive.value) return
  if (!(await ensureAccountDatabase())) return
  // Load the entitlement before the first pass so a Free Account never tries
  // to publish personal Spaces against the server paywall.
  await startSubscription()
  startSharingRealtime()
  startContentSync()
}

onMounted(() => {
  void startSession()
})

watch(user, (value) => {
  if (!value) {
    stopSharingRealtime()
    stopContentSync()
    stopSubscription()
  } else if (!authFlowActive.value) {
    void startSession()
  }
})

// Returning from Paddle hosted checkout: re-read the Subscription row and run
// a pass so newly entitled personal Spaces publish immediately.
watch(
  () => route.query.billing,
  async (value) => {
    if (value !== 'success' || !user.value || authFlowActive.value) return
    await refreshSubscription()
    void syncSpaceContent({ announce: false })
  }
)

// Reconnect after an offline edit: the pending markers are still behind.
function handleOnline(): void {
  startSharingRealtime()
  void syncSpaceContent()
}

if (import.meta.client) {
  window.addEventListener('online', handleOnline)
}

onBeforeUnmount(() => {
  if (import.meta.client) {
    window.removeEventListener('online', handleOnline)
  }
  stopSharingRealtime()
  stopContentSync()
  stopSubscription()
})

const { hasAccepted, consentStatus } = useCookieConsent()
const colorMode = useColorMode()

const LOCALE_STORAGE_KEY = 'minimind_locale'

function clearPreferences() {
  localStorage.removeItem('nuxt-color-mode')
  localStorage.removeItem(LOCALE_STORAGE_KEY)
}

// Restore saved locale on mount if consent was previously given
onMounted(async () => {
  if (hasAccepted.value) {
    const savedLocale = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (savedLocale && savedLocale !== locale.value) {
      await setLocale(savedLocale as 'en-GB' | 'es-ES')
    }
  }
})

// When consent is declined, clear all stored preferences
watch(consentStatus, (status) => {
  if (status === 'declined') clearPreferences()
})

// Persist color mode preference only when accepted
watch(
  () => colorMode.preference,
  () => {
    if (!hasAccepted.value) localStorage.removeItem('nuxt-color-mode')
  }
)

// Persist locale preference only when accepted
watch(locale, (newLocale) => {
  if (hasAccepted.value) {
    localStorage.setItem(LOCALE_STORAGE_KEY, newLocale)
  } else {
    localStorage.removeItem(LOCALE_STORAGE_KEY)
  }
})

/**
 * Request persistent storage permission on app startup
 */
async function requestPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) {
    // Check if storage is already persistent
    const isPersisted = await navigator.storage.persisted()

    if (isPersisted) {
      return
    }

    // Request persistent storage
    await navigator.storage.persist()
  }
}

onMounted(() => {
  requestPersistentStorage()
})

/**
 * Applies the given color to the UI as the primary color.
 * Updates both the foreground and background primary tones.
 * @param {string} color - a valid CSS color value
 */
function applyTheme(color: string) {
  document.documentElement.style.setProperty(
    '--ui-primary',
    `var(--color-context-${color}-fg)`
  )
  document.documentElement.style.setProperty(
    '--ui-primary-bg',
    `var(--color-context-${color}-bg)`
  )
}

watch(
  currentSpace,
  () => {
    if (!currentSpace.value) return
    // A background pass may materialise the account's Spaces while the
    // onboarding is covering an empty shell: once there is something to show,
    // the onboarding has nothing left to ask.
    if (appStore.isOnBoardingActive) appStore.finishOnboarding()
    applyTheme(currentSpace.value.color)
  },
  { immediate: true }
)

useDynamicFavicon()
useDynamicThemeColor()
</script>

<template>
  <UApp :locale="locales[locale as keyof typeof locales] as Locale<unknown>">
    <a
      href="#main-content"
      class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-[60] focus:rounded-xl focus:bg-default focus:px-3 focus:py-2 focus:ring focus:ring-primary"
    >
      {{ $t('skip_to_content') }}
    </a>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <NuxtRouteAnnouncer />
    <NuxtLoadingIndicator color="var(--ui-primary)" :height="4" />
    <UiConfirmDialog />
    <AppDeviceModeDialog />
    <AccountLogoutPendingDialog />
    <AppDonationDialog />
    <SpaceMoveDialog />
    <AppOnboardingPanel v-if="showOnboarding" />
    <Transition name="fade">
      <div
        v-if="isBootstrapping && !currentSpace"
        role="status"
        aria-live="polite"
        class="fixed z-50 inset-0 bg-default/80 backdrop-blur-xl grid place-items-center"
      >
        <div class="text-center">
          <UIcon
            name="i-iconoven-spinner"
            class="animate-spin text-4xl mb-4 mx-auto text-primary"
            aria-hidden="true"
          />
          <p class="text-lg font-medium">
            {{ $t('sync.syncing_data') }}
          </p>
        </div>
      </div>
    </Transition>
    <AppCookieBanner />
  </UApp>
</template>
