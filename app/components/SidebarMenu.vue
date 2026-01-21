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
        class="p-2 mb-4 overflow-hidden"
        color="neutral"
        trailing-icon="i-tabler-chevron-down"
        size="lg"
        @click="contextsStore.openContextSelector"
      >
        <div class="bg-[var(--ui-primary)] rounded-full w-6 h-6" />
        {{ contextsStore.currentContext?.name }}
      </UButton>
      <MuiSeparator class="mb-4" />
      <GeneralNavigation />
    </div>
    <!-- Bottom -->
    <div class="space-y-4">
      <div v-if="user">
        <div>{{ user.email }}</div>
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
        :label="$t('sync')"
      />
      <InstallPwaButton
        size="xl"
        class="w-full"
      />
    </div>
  </section>
</template>
