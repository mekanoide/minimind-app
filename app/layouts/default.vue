<script setup lang="ts">
const { isDesktop } = useDeviceType()
</script>

<template>
  <!-- Mobile Layout  -->
  <div v-if="!isDesktop" class="pt-16">
    <MobileHeader>
      <template #subheader><slot name="subheader" /></template>
    </MobileHeader>
    <main class="flex-1 px-4 pb-40 bg-default">
      <slot />
    </main>
    <MobileMenu />
    <div class="fixed bottom-20 right-2"><slot name="button" /></div>
  </div>

  <!-- Desktop Layout  -->
  <div v-else class="flex min-h-screen">
    <div class="fixed top-2 left-2 bottom-2 w-(--sidebar-width)">
      <SidebarMenu />
    </div>
    <!-- Mobile Menu at the bottom of the screen -->
    <div class="flex-1 ml-(--sidebar-width) pl-4 flex flex-col">
      <div class="sticky top-0 px-6 z-30 bg-default">
        <slot name="subheader" />
      </div>
      <main class="px-6 bg-default">
        <slot />
      </main>
    </div>
    <div class="fixed bottom-20 right-2"><slot name="button" /></div>
  </div>
</template>
