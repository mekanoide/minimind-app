<script setup lang="ts">
const { $pwa } = useNuxtApp()

const isInstalling = ref<boolean>(false)

const { size } = defineProps<{
  size: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
}>()

// Maneja la instalación
async function handleInstall() {
  console.log('Installing...')
  isInstalling.value = true
  if (!$pwa) {
    console.error('PWA no está disponible')
    return
  }
  await $pwa.install()
  console.log('Offline ready: ', $pwa.offlineReady)
  if ($pwa.offlineReady) {
    isInstalling.value = false
  }
}
</script>

<template>
  <UButton
    v-if="$pwa?.showInstallPrompt"
    icon="i-heroicons-arrow-down-tray"
    :size="size"
    color="neutral"
    variant="outline"
    :loading="isInstalling"
    :label="$t('install')"
    @click="handleInstall"
  />
</template>
