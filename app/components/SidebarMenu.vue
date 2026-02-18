<script lang="ts" setup>
import { useContextsStore } from '../stores/contexts'

const user = useSupabaseUser()
const { signOut } = useAuth()
const contextsStore = useContextsStore()

const handleSignout = () => {
  signOut()
}
</script>

<template>
  <section class="flex flex-col gap-4 h-full">
    <!-- Top -->
    <div class="flex-1">
      <UButton
        variant="ghost"
        class="p-2 w-full mb-4 overflow-hidden flex gap-2 items-center"
        color="neutral"
        size="lg"
        @click="contextsStore.openContextSelector"
      >
        <div class="bg-[var(--ui-primary)] rounded-full w-6 h-6" />
        <span class="flex-1 text-left truncate">
          {{ contextsStore.currentContext?.name }}
        </span>
        <UIcon
          name="i-tabler-chevron-down"
          size="24"
          class="ml-auto"
        />
      </UButton>
      <USeparator class="mb-4" />
      <GeneralNavigation />
    </div>
    <!-- Bottom -->
    <div class="space-y-4">
      <SponsorButton />
      <USeparator />
      <div v-if="user">
        <div>{{ $t('auth.connected') }}</div>
        <UButton
          variant="outline"
          class="w-full px-4 py-2 overflow-hidden mt-4"
          size="xl"
          color="neutral"
          icon="i-tabler-logout"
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
        icon="i-tabler-refresh"
        :label="$t('sync.sync_data')"
      />
      <InstallPwaButton
        size="xl"
        class="w-full"
      />
    </div>
  </section>
</template>
