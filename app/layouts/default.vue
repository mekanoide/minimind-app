<script setup lang="ts">
const { isDesktop } = useDeviceType()
const user = useSupabaseUser()
const { maybeRedirect } = useSeedMigration()
const spacesStore = useSpacesStore()

onMounted(() => {
  maybeRedirect()
})

watch(user, () => {
  maybeRedirect()
})
</script>

<template>
  <!-- Mobile Layout  -->
  <div v-if="!isDesktop">
    <MobileHeader>
      <template #subheader><slot name="subheader" /></template>
    </MobileHeader>
    <main class="flex-1 px-4 mt-16 mb-40 bg-default">
      <MigrationNotice class="mb-4" />
      <slot />
    </main>
    <MobileMenu />
  </div>

  <!-- Desktop Layout  -->
  <div v-else>
    <div
      class="fixed top-0 left-0 bottom-0 w-(--sidebar-width) py-2 px-4 md:px-6 md:py-3 border-r border-default border-l-4 border-l-primary"
    >
      <SidebarMenu />
    </div>
    <!-- Mobile Menu at the bottom of the screen -->
    <div class="ml-(--sidebar-width) pl-4 flex flex-col">
      <div class="sticky top-0 px-6 z-30 bg-default/60 backdrop-blur-xl">
        <slot name="subheader" />
      </div>
      <main class="p-6 bg-default">
        <MigrationNotice class="mb-4" />
        <slot />
      </main>
    </div>
  </div>
</template>
