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
    <AppTopBar>
      <template #subheader><slot name="subheader" /></template>
    </AppTopBar>
    <main class="flex-1 px-4 mt-16 mb-40 bg-default">
      <AppMigrationNotice class="mb-4" />
      <slot />
    </main>
    <AppTabBar />
  </div>

  <!-- Desktop Layout  -->
  <div v-else>
    <div
      class="sidebar fixed top-0 left-0 bottom-0 w-(--sidebar-width) p-4 border-l-4 border-l-primary"
    >
      <AppSidebar />
    </div>
    <!-- Mobile Menu at the bottom of the screen -->
    <div class="ml-(--sidebar-width) pl-4 flex flex-col">
      <div class="sticky top-0 px-6 z-30 bg-default/60 backdrop-blur-xl">
        <slot name="subheader" />
      </div>
      <main class="p-6 bg-default">
        <AppMigrationNotice class="mb-4" />
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
.sidebar {
  border-right: 1px solid transparent;
  border-image: repeating-linear-gradient(
      to bottom,
      transparent,
      transparent 8px,
      var(--ui-border) 8px,
      var(--ui-border) 9px
    )
    1;
}
</style>
