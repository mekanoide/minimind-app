<script setup lang="ts">
const { isDesktop } = useDeviceType()
const user = useSupabaseUser()
const { maybeRedirect } = useSeedMigration()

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
      <template v-if="$slots.subheader" #subheader>
        <slot name="subheader" />
      </template>
    </AppTopBar>
    <main class="flex-1 px-4 mt-24 mb-40 bg-default">
      <AppMigrationNotice class="mb-4" />
      <slot />
    </main>
    <AppTabBar />
  </div>

  <!-- Desktop Layout  -->
  <div v-else class="flex min-h-dvh">
    <nav
      :aria-label="$t('main_navigation')"
      class="max-h-dvh sticky top-0 bg-primary p-4 flex flex-col justify-between"
    >
      <div class="flex flex-col items-center gap-2">
        <SpaceIndicator variant="icon" />
        <USeparator orientation="horizontal" class="my-4" />
        <UTooltip :text="$t('home')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:home"
            to="/"
            class="relative text-inverted"
            active-class="active"
            size="xl"
            :aria-label="$t('home')"
          />
        </UTooltip>
        <UTooltip :text="$t('views.documents')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:dashboard"
            to="/documents"
            class="relative text-inverted"
            active-class="active"
            size="xl"
            :aria-label="$t('views.documents')"
          />
        </UTooltip>
        <UTooltip :text="$t('views.feed')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:timeline-posts"
            to="/feed"
            size="xl"
            class="relative text-inverted"
            active-class="active"
            :aria-label="$t('views.feed')"
          />
        </UTooltip>
        <UTooltip :text="$t('views.board')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:kanban"
            to="/board"
            size="xl"
            class="relative text-inverted"
            active-class="active"
            :aria-label="$t('views.board')"
          />
        </UTooltip>
      </div>
      <div class="flex flex-col items-center gap-2">
        <UTooltip :text="$t('settings.title')" :content="{ side: 'right' }">
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-iconoven:settings"
            to="/settings"
            size="xl"
            class="relative text-inverted"
            active-class="active"
            :aria-label="$t('settings.title')"
          />
        </UTooltip>
        <AppSyncButton />
      </div>
    </nav>

    <div class="flex-1 min-h-dvh">
      <div v-if="$slots.subheader" class="sticky top-0 z-30 bg-default/80 backdrop-blur-xl">
        <slot name="subheader" />
      </div>
      <main class="p-4 md:px-8 md:py-4 bg-default">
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
  right: -1rem;
  width: 0.5rem;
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
