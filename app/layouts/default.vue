<script setup lang="ts">
import { useContextsStore } from '../stores/contexts'

const user = useSupabaseUser()

const contextsStore = useContextsStore()
</script>

<template>
  <div class="lg:flex lg:min-h-screen">
    <MobileHeader class="lg:hidden" />
    <!-- Desktop Menu on the left -->
    <div
      class="hidden lg:block lg:fixed p-4 w-[var(--sidebar-width)] bg-elevated/60 dark:bg-elevated/60 top-2 left-2 bottom-2 content-between rounded-3xl"
    >
      <SidebarMenu />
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
