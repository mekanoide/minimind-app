<script setup lang="ts">
const { isDesktop } = useDeviceType()
const route = useRoute()
const { count: notificationCount } = useNotificationFeed()

/** The Tasks board fills the visible area above the mobile tab bar instead of
 *  padding the bottom of a scrolling page. */
const isTasksView = computed(() => route.path === '/tasks')
</script>

<template>
  <!-- Mobile Layout  -->
  <div v-if="!isDesktop">
    <AppTopBar>
      <template v-if="$slots.subheader" #subheader>
        <slot name="subheader" />
      </template>
    </AppTopBar>
    <main id="main-content" class="flex-1 px-4 mt-24 bg-default" :class="isTasksView ? '' : 'mb-40'">
      <AppMigrationNotice class="mb-4" />
      <slot />
    </main>
    <AppTabBar />
  </div>

  <!-- Desktop Layout  -->
  <div v-else class="flex min-h-dvh">
    <nav
      :aria-label="$t('main_navigation')"
      class="max-h-dvh sticky top-0 px-2 py-4 flex flex-col justify-between bg-primary-bg w-(--sidebar-width)"
    >
      <div class="flex flex-col items-stretch gap-2">
        <SpaceIndicator variant="icon" class="mb-4" />
        <UTooltip :text="$t('views.documents')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:dashboard"
            to="/documents"
            class="relative text-inverted font-normal justify-start"
            active-class="active font-bold!"
            size="xl"
            :label="$t('views.documents')"
          />
        </UTooltip>
        <UTooltip :text="$t('views.journal')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:timeline-posts"
            to="/journal"
            size="xl"
            class="relative text-inverted font-normal justify-start"
            active-class="active font-bold!"
            :label="$t('views.journal')"
          />
        </UTooltip>
        <UTooltip :text="$t('views.tasks')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:kanban"
            to="/tasks"
            size="xl"
            class="relative text-inverted font-normal justify-start"
            active-class="active font-bold!"
            :label="$t('views.tasks')"
          />
        </UTooltip>
        <UTooltip :text="$t('notifications')" :content="{ side: 'right' }">
          <div class="relative">
            <UButton
              variant="ghost"
              color="neutral"
              icon="i-iconoven-bell"
              to="/notifications"
              class="relative w-full text-inverted font-normal justify-start"
              active-class="active font-bold!"
              size="xl"
              :label="$t('notifications')"
              :aria-label="
                notificationCount > 0
                  ? `${$t('notifications')} (${$t('notifications_count', { count: notificationCount })})`
                  : $t('notifications')
              "
            />
            <div
              class="absolute -top-1 bg-inverted dark:bg-default min-w-5 h-5 rounded-full text-center text-sm text-primary-bg"
              v-if="notificationCount > 0"
              aria-hidden="true"
            >
              {{ notificationCount }}
            </div>
          </div>
        </UTooltip>
        <UTooltip :text="$t('settings.title')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:settings"
            to="/settings"
            size="xl"
            class="relative text-inverted font-normal justify-start"
            active-class="active font-bold!"
            :label="$t('settings.title')"
          />
        </UTooltip>
      </div>
      <div class="flex flex-col items-stretch gap-2">
        <AppSyncButton />
      </div>
    </nav>

    <div class="flex-1 min-w-0 min-h-dvh">
      <div
        v-if="$slots.subheader"
        role="region"
        :aria-label="$t('views.toolbar')"
        class="sticky top-0 z-30"
      >
        <slot name="subheader" />
      </div>
      <main id="main-content" class="p-4 md:px-8 md:py-4 bg-default">
        <AppMigrationNotice class="mb-4" />
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
.active::after {
  content: '';
  position: absolute;
  top: 50%;
  z-index: 100;
  right: -0.55rem;
  width: 0.675rem;
  height: 1.5rem;
  border-radius: 5rem;
  background-color: var(--ui-bg);
  clip-path: polygon(100% 0%, 100% 100%, 0% 50%);
  animation: appear 200ms ease-in-out forwards;
}

@keyframes appear {
  from {
    translate: 1rem -50%;
  }
  to {
    translate: 0 -50%;
  }
}
</style>
