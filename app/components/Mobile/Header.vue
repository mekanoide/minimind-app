<script setup lang="ts">
import { useScroll } from "@vueuse/core";

const { directions } = useScroll(window, { behavior: "smooth" });

const isShowingHeader = ref<boolean>(true);

const user = useSupabaseUser();

const isOnline = computed(() => {
  return user.value !== null;
});

const isSidebarMenuOpen = ref<boolean>(false);

watch(directions, (newValue) => {
  if (newValue.bottom) {
    isShowingHeader.value = false;
  }
  if (newValue.top) {
    isShowingHeader.value = true;
  }
});
</script>

<template>
  <header
    class="fixed left-0 right-0 top-0 z-30 duration-100 transition-all bg-primary text-inverted px-4 flex justify-between items-center gap-2 h-16"
    :class="isShowingHeader ? 'translate-y-0' : 'fixed -translate-y-20'"
  >
    <!-- Menu button -->
    <USlideover v-model:open="isSidebarMenuOpen" side="left">
      <UButton
        :title="$t('open_menu')"
        variant="ghost"
        class="text-current"
        icon="i-mingcute-menu-line"
      />
      <template #content>
        <div class="flex min-h-0 flex-1 flex-col gap-3">
          <div class="min-h-0 flex-1 overflow-y-auto">
            <SidebarMenu />
          </div>
        </div>
      </template>
    </USlideover>
    <!-- Space selector and actions -->
    <SpaceIndicator />
    <!-- Sync status -->
    <MobileSyncButton :online="isOnline" />
  </header>
  <div
    class="sticky px-4 mb-2 z-30 transition-all duration-200 backdrop-blur-xl bg-default/80"
    :class="isShowingHeader ? 'top-16' : 'top-0 shadow-lg'"
  >
    <slot name="subheader" />
  </div>
</template>
