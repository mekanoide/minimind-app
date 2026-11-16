<script setup lang="ts">
import { useSpaceSyncStatusStore } from '../stores/spaceSyncStatus'

const props = defineProps<{ spaceId: string }>()

const { t } = useI18n()
const statusStore = useSpaceSyncStatusStore()

const status = computed(() => statusStore.statusFor(props.spaceId))

/**
 * Sync state of one Space as an icon: what happened in the last pass, and why
 * this device may be missing content. `idle` renders nothing.
 */
const view = computed(() => {
  const current = status.value
  switch (current.phase) {
    case 'syncing':
      return {
        icon: 'i-mingcute-refresh-4-line',
        class: 'animate-spin opacity-70',
        label: t('spaces.sync.syncing')
      }
    case 'offline':
      return {
        icon: 'i-mingcute-device-line',
        class: 'opacity-70',
        label: t('spaces.sync.offline')
      }
    case 'error':
      return {
        icon: 'i-mingcute-alert-line',
        class: 'text-error',
        label: t('spaces.sync.error')
      }
    case 'unreadable':
      return {
        icon: 'i-mingcute-lock-line',
        class: 'text-warning',
        label:
          current.unreadable > 0
            ? t('spaces.sync.unreadable', { count: current.unreadable })
            : t('spaces.sync.key_missing')
      }
    default:
      return null
  }
})
</script>

<template>
  <span
    v-if="view"
    role="img"
    class="inline-flex shrink-0 items-center"
    :aria-label="view.label"
    :title="view.label"
  >
    <UIcon :name="view.icon" size="16" :class="view.class" aria-hidden="true" />
  </span>
</template>
