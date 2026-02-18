<script setup lang="ts">
import { useContextsStore } from './stores/contexts'
import type { Locale } from '@nuxt/ui'

const { locales, locale } = useI18n()

const appStore = useAppStore()
const contextsStore = useContextsStore()
const currentContext = computed(() => contextsStore.currentContext)

const { isSyncing } = useSync()

const user = useSupabaseUser()
const { hasEncryptionKey } = useEncryption()
const needsReauth = computed(() => !!user.value && !hasEncryptionKey())

/**
 * Request persistent storage permission on app startup
 */
async function requestPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) {
    // Check if storage is already persistent
    const isPersisted = await navigator.storage.persisted()

    if (isPersisted) {
      console.log('Persistent storage already granted')
      return
    }

    // Request persistent storage
    const granted = await navigator.storage.persist()
    console.log(`Persistent storage request result: ${granted}`)
  }
}

onMounted(() => {
  requestPersistentStorage()
})

/**
 * Applies the given color to the UI as the primary color.
 * Does so by updating the '--ui-primary' CSS variable.
 * @param {string} color - a valid CSS color value
 */
function applyTheme(color: string) {
  // Update CSS Variable
  document.documentElement.style.setProperty(
    '--ui-primary',
    `var(--color-context-${color})`
  )
}

function handleCloseContextSelector() {
  contextsStore.isShowingContexts = false
}

watch(
  currentContext,
  () => {
    if (!currentContext.value) return
    applyTheme(currentContext.value.color)
  },
  { immediate: true }
)

useDynamicFavicon()
</script>

<template>
  <UApp :locale="locales[locale as keyof typeof locales] as Locale<unknown>">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <NuxtRouteAnnouncer />
    <NuxtLoadingIndicator color="var(--ui-primary)" :height="4" />
    <ResponsiveDialog v-model="contextsStore.isShowingContexts">
      <ContextSelector @close="handleCloseContextSelector" />
    </ResponsiveDialog>
    <SeedReauthPrompt v-if="needsReauth" />
    <OnboardingPanel v-if="appStore.isOnBoardingActive" />
    <Transition appear name="slide-up">
      <div
        v-if="isSyncing"
        class="fixed bottom-4 left-2 right-2 text-xs z-50 grid place-items-center pointer-events-none"
      >
        <div
          class="p-2 mx-auto bg-default shadow-lg rounded-3xl flex items-center justify-center gap-2"
        >
          <UIcon name="i-tabler-refresh" class="animate-spin" />
          {{ $t('syncing') }}
        </div>
      </div>
    </Transition>
  </UApp>
</template>
