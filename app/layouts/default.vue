<script setup lang="ts">
import { useContextsStore } from '../stores/contexts'

// const user = useSupabaseUser()

const contextsStore = useContextsStore()
</script>

<template>
  <div class="lg:flex lg:min-h-screen">
    <MobileHeader class="lg:hidden" />
    <!-- Desktop Menu on the left -->
    <div
      class="hidden lg:grid lg:fixed p-4 w-[var(--sidebar-width)] bg-neutral-200/20 dark:bg-neutral-800/20 top-2 left-2 bottom-2 content-between rounded-3xl"
    >
      <!-- Top -->
      <div class="grid">
        <UButton
          variant="ghost"
          class="p-2 mb-4 overflow-hidden"
          color="neutral"
          trailing-icon="i-tabler-chevron-down"
          size="lg"
          @click="contextsStore.openContextSelector"
        >
          <div class="bg-[var(--ui-primary)] rounded-full w-6 h-6" />
          {{ contextsStore.currentContext?.name }}
        </UButton>
        <USeparator class="mb-4" />
        <GeneralNavigation />
      </div>
      <!-- Bottom -->
      <div class="space-y-4">
        <!--         <UButton
          class="border w-full"
          size="lg"
          to="/auth"
          >{{ $t('logout') }}</UButton
        >
        <div v-if="user">
          <div>{{ user.email }}</div>
          <UButton
            variant="solid"
            class="px-4 py-2 border overflow-hidden mt-2"
            color="primary"
            to="/auth"
            icon="i-tabler-logout"
            :label="$t('auth.logout')" />
        </div>
        <UButton
          v-else
          variant="solid"
          class="w-full px-4 py-2 border overflow-hidden"
          color="primary"
          size="lg"
          to="/auth"
          icon="i-tabler-refresh"
          :label="$t('sync')" /> -->
      </div>
    </div>
    <!-- Mobile Menu at the bottom of the screen -->
    <div class="flex gap-2 lg:hidden fixed left-2 right-2 bottom-2 z-20">
      <MobileMenu class="flex-1" />
      <slot name="button" />
    </div>
    <main
      class="lg:overflow-y-auto lg:ml-[var(--sidebar-width)] flex-1 lg:col-span-10 px-4 pt-8 pb-24 mt-16 lg:mt-0 lg:py-8 lg:px-12 bg-[var(--ui-bg)] rounded-t-4xl lg:rounded-l-4xl lg:rounded-tr-none"
    >
      <slot />
    </main>
  </div>
</template>
