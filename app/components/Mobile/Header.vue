<script setup lang="ts">
import { useContextsStore } from '../../stores/contexts'

const user = useSupabaseUser()

const isOnline = computed(() => {
  return user.value !== null
})

const isSidebarMenuOpen = ref<boolean>(false)
const contextsStore = useContextsStore()
</script>

<template>
  <PageHeader>
    <!-- Menu button -->
    <template #left>
      <USlideover
        v-model:open="isSidebarMenuOpen"
        side="left">
        <UButton
          :title="$t('open_menu')"
          variant="ghost"
          class="text-current"
          icon="i-mingcute-menu-line" />
        <template #content>
          <SidebarMenu />
        </template>
      </USlideover>
    </template>
    <!-- Title -->
    <template #center>
      <UButton
        variant="solid"
        class="w-full px-4 py-2 rounded-3xl text-ellipsis overflow-hidden"
        color="primary"
        icon="i-mingcute-classify-line"
        :label="contextsStore.currentContext?.name"
        size="lg"
        @click="contextsStore.openContextSelector" />
    </template>
    <!-- Sync status -->
    <template #right>
      <MobileSyncButton :online="isOnline" />
    </template>
  </PageHeader>
</template>
