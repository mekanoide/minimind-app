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
    <!-- Top -->
    <div class="flex-1">
      <SpaceIndicator v-if="isDesktop" class="w-full mb-4" />
      <USeparator v-if="isDesktop" class="mb-4" />
      <GeneralNavigation />
    </div>
    <!-- Bottom -->
    <div class="space-y-4">
      <div v-if="user" class="space-y-2">
        <p class="px-1 text-muted truncate" :title="userEmail">
          {{ userEmail }}
        </p>
        <UButton
          variant="ghost"
          class="w-full px-4 py-2 overflow-hidden"
          size="xl"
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
      <footer class="flex gap-2 flex-wrap">
        <ULink to="/terms" target="_blank" class="text-xs underline">
          {{ $t('terms.short_link') }}
        </ULink>
        <ULink to="/privacy" target="_blank" class="text-xs underline">
          {{ $t('privacy.short_link') }}
        </ULink>
        <ULink to="mailto:hello@minimind.es" target="_blank" class="text-xs underline">
          {{ $t('contact') }}
        </ULink>
      </footer>
    </div>
  </section>
</template>
