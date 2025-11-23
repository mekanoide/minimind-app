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
        <UButton
          color="primary"
          size="xl"
          class="mx-auto"
          :label="$t('onboarding.start')"
          @click="appStore.finishOnboarding"
        >
          {{ $t('onboarding.start') }}
        </UButton>
        <!--         <UButton
          color="primary"
          size="xl"
          :label="$t('onboarding.start')"
          disabled
          @click="appStore.finishOnboarding"
        >
          {{ $t('onboarding.sync_data') }}
        </UButton> -->
      </div>
    </div>
  </section>
</template>
