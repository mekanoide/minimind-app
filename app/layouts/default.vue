<script setup lang="ts">
const { isDesktop } = useDeviceType()
</script>

<template>
  <!-- Mobile Layout  -->
  <div v-if="!isDesktop">
    <MobileHeader />
    <slot name="subheader" />
    <main class="flex-1 px-4 pt-8 pb-24 mt-16 bg-[var(--ui-bg)]">
      <slot />
    </main>
    <MobileMenu />
    <div class="fixed bottom-20 right-2"><slot name="button" /></div>
  </div>

  <!-- Desktop Layout  -->
  <div
    v-else
    class="min-h-screen">
    <div
      class="fixed p-4 w-[var(--sidebar-width)] bg-elevated/60 dark:bg-elevated/60 top-2 left-2 bottom-2 content-between rounded-3xl">
      <SidebarMenu />
    </div>
    <!-- Mobile Menu at the bottom of the screen -->
    <div class="sticky top-0 px-4 py-6 z-30 ml-[var(--sidebar-width)]">
      <slot name="subheader" />
    </div>
    <main
      class="overflow-y-auto ml-[var(--sidebar-width)] flex-1 px-4 pt-8 pb-24 mt-0 py-8 px-12 bg-[var(--ui-bg)]">
      <slot />
    </main>
    <div class="fixed bottom-20 right-2"><slot name="button" /></div>
  </div>
</template>
