<script setup lang="ts">
import { useContextsStore } from '../../stores/contexts'

const user = useSupabaseUser()

const auth = useAuth()

const isOnline = computed(() => {
  return user.value !== null
})

const isSidebarMenuOpen = ref<boolean>(false)
const contextsStore = useContextsStore()

function handleLogout() {
  auth.signOut()
}
</script>

<template>
  <PageHeader>
    <!-- Menu button -->
    <div class="col-start-1">
      <USlideover
        v-model:open="isSidebarMenuOpen"
        side="left"
      >
        <UButton
          :title="$t('open_menu')"
          variant="ghost"
          class="text-current"
          icon="i-tabler-menu-2"
        />
        <template #content>
          <SidebarMenu />
        </template>
      </USlideover>
    </div>
    <!-- Title -->
    <div class="col-start-2 grid items-center justify-center font-semibold">
      <UButton
        variant="solid"
        class="w-full px-4 py-2 rounded-3xl text-ellipsis overflow-hidden"
        color="primary"
        size="lg"
        trailing-icon="i-tabler-chevron-down"
        :label="contextsStore.currentContext?.name"
        @click="contextsStore.openContextSelector"
      />
    </div>
    <!-- Sync status -->
    <div class="col-start-3 flex justify-end">
      <!--       <UPopover side="right">
        <MobileSyncButton :online="isOnline" />
        <template #content>
          <div
            v-if="isOnline"
            class="space-y-4"
          >
            <p>{{ user?.email }}</p>
            <UButton
              :label="$t('auth.logout')"
              color="neutral"
              variant="outline"
              class="w-full"
              size="xl"
              @click="handleLogout"
            />
          </div>
          <div v-else>
            <UButton
              :label="$t('auth.login')"
              color="primary"
              class="w-full"
              size="xl"
              to="/auth"
            />
          </div>
        </template>
      </UPopover> -->
    </div>
  </PageHeader>
</template>
