<script setup lang="ts">
import { useScroll } from '@vueuse/core'

const { directions } = useScroll(window, { behavior: 'smooth' })
const { count: notificationCount } = useNotificationFeed()

const isShowingHeader = ref<boolean>(true)

watch(directions, (newValue) => {
  if (newValue.bottom) {
    isShowingHeader.value = false
  }
  if (newValue.top) {
    isShowingHeader.value = true
  }
})
</script>

<template>
  <header
    class="fixed left-0 right-0 top-0 z-30 duration-200 transition-all text-inverted px-4 flex justify-between items-center gap-2 h-16 bg-primary-bg"
    :class="isShowingHeader ? 'translate-y-0' : 'fixed -translate-y-20'"
  >
    <!-- Space selector and actions -->
    <div class="flex-1 grid mb-3">
      <SpaceIndicator variant="mobile" />
    </div>
    <!-- Sync status -->
    <div class="flex shrink-0">
      <AppSyncButton variant="icon" />
      <UButton
        variant="ghost"
        class="text-current"
        size="xl"
        to="/notifications"
        :aria-label="
          notificationCount > 0
            ? `${$t('notifications')} (${$t('notifications_count', { count: notificationCount })})`
            : $t('notifications')
        "
        icon="i-iconoven-bell"
      />
      <UButton
        variant="ghost"
        class="text-current"
        size="xl"
        to="/settings"
        :aria-label="$t('settings.title')"
        icon="i-iconoven-settings"
      />
    </div>
  </header>
  <!-- The blur lives on a pseudo-element: `backdrop-filter` on the sticky
       wrapper itself would make it the containing block for the capture
       overlay's `fixed inset-0`, clipping the blur to this bar. -->
  <div
    v-if="$slots.subheader"
    role="region"
    :aria-label="$t('views.toolbar')"
    class="sticky px-4 mb-2 z-30 transition-all duration-200 before:absolute before:inset-0 before:-z-10 before:bg-default/80 before:backdrop-blur-xl before:content-['']"
    :class="isShowingHeader ? 'top-16' : 'top-0 shadow-lg'"
  >
    <slot name="subheader" />
  </div>
</template>
