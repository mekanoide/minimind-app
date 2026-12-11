<script lang="ts" setup>
const user = useSupabaseUser()
const { requestSignOut } = useLogout()

/** The email is the account identity, so it is shown as-is, legacy addresses included. */
const userEmail = computed(() => user.value?.email ?? '')

const handleSignout = () => {
  requestSignOut()
}
</script>

<template>
  <section class="flex flex-col justify-between">
    <!-- Top: navigation and quick label filters. This area shrinks and scrolls,
         so the account row below stays reachable however many labels exist. -->
    <div class="flex-1">
      <NuxtLink
        to="/settings"
        class="flex items-center gap-2 p-2 rounded-xl font-bold transition-all duration-300 hover:bg-elevated"
        exact-active-class="text-primary"
      >
        <UIcon name="i-tabler-adjustments-horizontal" size="24" />
        <span>{{ $t('settings.title') }}</span>
      </NuxtLink>
      <USeparator class="my-4" />
      <LabelFilterList />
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
          icon="i-tabler-logout"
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
        icon="i-tabler-refresh"
        :label="$t('sync.sync_data')"
      />
      <AppInstallPwaButton size="lg" class="w-full" />
    </div>
  </section>
</template>
