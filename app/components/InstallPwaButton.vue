<script setup lang="ts">
const { $pwa } = useNuxtApp()

const isInstalling = ref<boolean>(false)

const { size } = defineProps<{
  size: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
}>()

// Maneja la instalación
async function handleInstall() {
  console.log('Installing...')
  if (!$pwa) {
    console.error('PWA no está disponible')
    return
  }
  await $pwa.install()
  console.log('Offline ready: ', $pwa.offlineReady)
}
</script>

<template>
  <UButton
    icon="i-heroicons-arrow-down-tray"
    :size="size"
    color="neutral"
    variant="outline"
    :loading="isInstalling"
    @click="handleInstall"
  >
    {{ $t('install') }}
  </UButton>
</template>
