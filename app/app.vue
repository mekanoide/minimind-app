<script setup lang="ts">
import { setupSyncHooks } from './services/db'
import { useAppStore } from './stores/app'
import { useContextsStore } from './stores/contexts'
import type { Locale } from '@nuxt/ui'

const { locales, locale } = useI18n()

const appStore = useAppStore()
const contextsStore = useContextsStore()
const currentContext = computed(() => contextsStore.currentContext)

const { isSyncing } = useSync()

onMounted(async () => {
  setupSyncHooks()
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
  <UApp :locale="locales[locale] as Locale">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <NuxtRouteAnnouncer />
    <NuxtLoadingIndicator
      color="var(--ui-primary)"
      :height="4"
    />
    <AdaptativeDialog v-model="contextsStore.isShowingContexts">
      <ContextSelector />
    </AdaptativeDialog>
    <ConfirmationDialog />
    <OnboardingPanel v-if="appStore.isOnBoardingActive" />
    <!--     <div class="fixed z-50 right-0 top-0 text-xs">{{ syncStats }}</div> -->
    <div v-if="isSyncing">{{ $t('syncing') }}</div>
  </UApp>
</template>
