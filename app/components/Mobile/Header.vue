<script setup lang="ts">
import { useContextsStore } from '../../stores/contexts'

const isOpen = ref<boolean>(false)
const contextsStore = useContextsStore()

const isSyncing = ref<boolean>(false)
</script>

<template>
  <PageHeader>
    <!-- Menu button -->
    <div class="col-start-1">
      <USlideover
        v-model:open="isOpen"
        side="left"
      >
        <UButton
          :title="$t('open_menu')"
          variant="ghost"
          class="text-current"
          icon="i-tabler-menu-2"
        />
        <template #body>
          <div class="h-full p-4">
            <GeneralNavigation @close="isOpen = false" />
          </div>
        </template>
      </USlideover>
    </div>
    <!-- Title -->
    <div class="col-start-2 grid items-center justify-center font-semibold">
      <UButton
        variant="solid"
        class="w-full px-4 py-2 rounded-3xl border text-ellipsis overflow-hidden"
        color="primary"
        size="lg"
        trailing-icon="i-tabler-arrows-exchange"
        :label="contextsStore.currentContext?.name"
        @click="contextsStore.openContextSelector"
      />
      <!--       <UButton
        :label="contextsStore.currentContext?.name"
        class="text-center whitespace-nowrap overflow-hidden text-ellipsis"
        @click="contextsStore.openContextSelector"
      /> -->
      <!--       <NuxtLink :title="$t('home')" to="/">
        <LogoIcon :size="32" />
      </NuxtLink> -->
    </div>
    <!-- Sync status -->
    <div class="col-start-3 flex justify-end">
      <UButton
        :title="isSyncing ? 'Sincronizando...' : 'Modo local'"
        variant="ghost"
        class="text-current"
        :icon="isSyncing ? 'i-tabler-cloud-upload' : 'i-tabler-cloud-off'"
        :loading="isSyncing"
      />
    </div>
  </PageHeader>
</template>
