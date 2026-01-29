<script lang="ts" setup>
import { useAppStore } from '../stores/app'

const appStore = useAppStore()
</script>

<template>
  <section
    class="fixed z-50 inset-2 rounded-3xl shadow-md bg-default/80 p-4 backdrop-blur-3xl"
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
      <div
        role="menu"
        class="flex gap-4 mt-12"
      >
        <div class="flex-1 space-y-4">
          <UButton
            color="primary"
            size="xl"
            class="w-full"
            :label="$t('onboarding.start')"
            @click="appStore.finishOnboarding"
          />
          <small class="text-neutral-700 dark:text-neutral-400 space-y-2">
            <p
              v-for="(p, index) in $tm('onboarding.start_info')"
              :key="index"
              class="grid grid-cols-[auto_1fr] gap-1"
            >
              <UIcon
                name="i-tabler-check"
                size="16"
                class="w-4"
              />
              <span>{{ $rt(p) }}</span>
            </p>
          </small>
        </div>
        <div class="flex-1 space-y-4">
          <UButton
            color="primary"
            variant="outline"
            class="w-full"
            size="xl"
            :label="$t('onboarding.sign_up')"
            to="/auth"
          />
          <small class="text-neutral-700 dark:text-neutral-400 space-y-2">
            <p
              v-for="(p, index) in $tm('onboarding.sign_up_info')"
              :key="index"
              class="grid grid-cols-[auto_1fr] gap-1"
            >
              <UIcon
                name="i-tabler-check"
                size="16"
                class="w-4"
              />
              <span>{{ $rt(p) }}</span>
            </p>
          </small>
        </div>
      </div>
    </div>
    <footer><InstallPwaButton size="xl" /></footer>
  </section>
</template>
