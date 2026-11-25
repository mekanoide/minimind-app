<script lang="ts" setup>
const user = useSupabaseUser()
const { requestSignOut } = useLogout()
const { isDesktop } = useDeviceType()

/** The email is the account identity, so it is shown as-is, legacy addresses included. */
const userEmail = computed(() => user.value?.email ?? '')

const handleSignout = () => {
  requestSignOut()
}
</script>

<template>
  <section class="flex flex-col gap-4 h-full content-between">
    <!-- Top: views and quick label filters. This area shrinks and scrolls, so
         the account row below stays reachable however many labels exist. -->
    <div class="flex-1 min-h-0 overflow-y-auto">
      <SpaceIndicator v-if="isDesktop" class="w-full mb-4" />
      <!--       <USeparator v-if="isDesktop" class="mb-4" />
      <GeneralNavigation /> -->
      <USeparator v-if="isDesktop" class="my-4" />
      <SidebarLabels />
    </div>
    <!-- Bottom -->
    <div class="space-y-4">
      <div v-if="user" class="flex gap-2 items-center">
        <p class="flex-1 truncate" :title="userEmail">
          {{ userEmail }}
        </p>
        <UButton
          variant="ghost"
          size="lg"
          color="neutral"
          icon="i-mingcute-exit-line"
          :aria-label="$t('auth.logout')"
          @click="handleSignout()"
        />
      </div>
      <UButton
        v-else
        variant="solid"
        class="w-full px-4 py-2 overflow-hidden"
        color="primary"
        size="lg"
        to="/auth"
        icon="i-mingcute-refresh-4-line"
        :label="$t('sync.sync_data')"
      />
      <InstallPwaButton size="xl" class="w-full" />
    </div>
  </section>
</template>
