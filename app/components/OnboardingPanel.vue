<script lang="ts" setup>
import { useAppStore } from '../stores/app'

const appStore = useAppStore()
</script>

<template>
  <section class="fixed z-50 inset-0 bg-neutral-100 dark:bg-neutral-800 p-4">
    <div class="mx-auto max-w-2xl">
      <LogoComplete class="h-6 my-8 text-primary dark:text-primary mx-auto" />
      <h1 class="text-4xl font-bold text-balance">
        {{ $t('onboarding.title') }}
      </h1>
      <p class="text-lg my-4">{{ $t('onboarding.description') }}</p>
      <div
        role="menu"
        class="flex gap-2"
      >
        <InstallPwaButton size="xl" />
        <UButton
          color="primary"
          size="xl"
          :label="$t('onboarding.start')"
          @click="appStore.finishOnboarding"
        >
          {{ $t('onboarding.start') }}
        </UButton>
      </div>
    </div>
    <div class="text-xs">
      <div>Show Install Button {{ $pwa?.showInstallPrompt }}</div>
      <div>Is installed {{ $pwa?.isPWAInstalled }}</div>
      <div>Offline ready {{ $pwa?.offlineReady }}</div>
    </div>
  </section>
</template>
