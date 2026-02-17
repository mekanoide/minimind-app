<script lang="ts" setup>
import { useAppStore } from '../stores/app'

const appStore = useAppStore()

function handleLogin() {
  appStore.finishOnboarding()
  navigateTo('/auth')
}

function handleFinishOnboarding() {
  appStore.finishOnboarding()
}
</script>

<template>
  <section
    class="fixed z-50 inset-0 bg-default/80 p-4 backdrop-blur-3xl overflow-y-auto"
  >
    <div class="mx-auto max-w-2xl">
      <LogoIcon class="h-12 my-8 text-primary dark:text-primary mx-auto" />
      <h1 class="text-4xl font-bold text-balance">
        {{ $t('onboarding.title') }}
      </h1>
      <p
        v-for="(p, index) in $tm('onboarding.description')"
        :key="index"
        class="text-lg my-4"
      >
        {{ $rt(p) }}
      </p>
      <div role="menu" class="flex gap-4 mt-12">
        <div class="flex-1 space-y-4">
          <UButton
            color="primary"
            size="xl"
            class="w-full"
            :label="$t('onboarding.start')"
            @click="handleFinishOnboarding"
          />
        </div>
        <div class="flex-1 space-y-4">
          <UButton
            color="primary"
            variant="outline"
            class="w-full"
            size="xl"
            :label="$t('onboarding.sign_in')"
            @click="handleLogin"
          />
        </div>
      </div>
    </div>
    <footer><InstallPwaButton size="xl" /></footer>
  </section>
</template>
