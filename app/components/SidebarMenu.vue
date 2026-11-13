<script lang="ts" setup>
const user = useSupabaseUser()
const { requestSignOut } = useLogout()
const { isDesktop } = useDeviceType()

const email = computed(() => user.value?.email ?? '')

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
      <SponsorButton />
      <div v-if="user" class="space-y-2">
        <!-- The mobile menu carries the account in its header instead, so the
             address is not repeated above the same logout button. -->
        <p
          v-if="isDesktop && email"
          class="px-1 text-xs text-muted truncate"
          :title="email"
        >
          {{ email }}
        </p>
        <UButton
          variant="outline"
          class="w-full px-4 py-2 overflow-hidden"
          size="xl"
          color="neutral"
          icon="i-mingcute-exit-line"
          :label="$t('auth.logout')"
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
        <ULink
          to="mailto:hello@minimind.es"
          target="_blank"
          class="text-xs underline"
        >
          {{ $t('contact') }}
        </ULink>
      </footer>
    </div>
  </section>
</template>
