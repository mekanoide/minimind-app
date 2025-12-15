<script setup lang="ts">
import { useContextsStore } from '../stores/contexts'

const user = useSupabaseUser()

const version = useRuntimeConfig().public.appVersion
const contextsStore = useContextsStore()
</script>

<template>
  <div class="lg:flex lg:min-h-screen">
    <MobileHeader class="lg:hidden" />
    <!-- Desktop Menu on the left -->
    <div
      class="hidden lg:grid p-4 dark:text-inverted w-64 bg-[var(--ui-primary)] sticky top-0 h-dvh content-between"
    >
      <!-- Top -->
      <div class="grid">
        <div class="text-xs">{{ $t('version') }} {{ version }}</div>
        <UButton
          variant="solid"
          class="px-4 py-2 mb-4 border overflow-hidden"
          color="primary"
          size="lg"
          trailing-icon="i-tabler-arrows-exchange"
          :label="contextsStore.currentContext?.name"
          @click="contextsStore.openContextSelector"
        />
        <GeneralNavigation />
      </div>
      <!-- Bottom -->
      <div class="space-y-4">
        <!--         <UButton
          class="border w-full"
          size="lg"
          to="/auth"
          >{{ $t('logout') }}</UButton
        > -->

        <div v-if="user">
          <div>{{ user.email }}</div>
          <UButton
            variant="solid"
            class="px-4 py-2 border overflow-hidden mt-2"
            color="primary"
            to="/auth"
            icon="i-tabler-logout"
            :label="$t('auth.logout')"
          />
        </div>
        <UButton
          v-else
          variant="solid"
          class="w-full px-4 py-2 border overflow-hidden"
          color="primary"
          size="lg"
          to="/auth"
          icon="i-tabler-refresh"
          :label="$t('sync')"
        />
      </div>
    </div>
    <!-- Mobile Menu at the bottom of the screen -->
    <div class="flex gap-2 lg:hidden fixed left-2 right-2 bottom-2 z-20">
      <MobileMenu class="flex-1" />
      <slot name="button" />
    </div>
    <main
      class="lg:overflow-y-auto flex-1 lg:col-span-10 px-4 pt-8 pb-24 mt-16 lg:mt-0 lg:py-8 lg:px-12 bg-[var(--ui-bg)] rounded-t-4xl lg:rounded-l-4xl lg:rounded-tr-none"
    >
      <slot />
    </main>
  </div>
</template>
