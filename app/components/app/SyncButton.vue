<script lang="ts" setup>
const { requestSignOut } = useLogout()
const { t } = useI18n()
const toast = useToast()
const supabaseConfigured = useRuntimeConfig().public.supabaseConfigured
const user = useSupabaseUser()
const spacesStore = useSpacesStore()

const props = defineProps<{
  variant: 'icon' | null
}>()

const isIcon = computed(() => props.variant === 'icon')

const online = computed(() => user.value !== null)
const currentSpaceId = computed(() => spacesStore.currentSpace?.id)
const spaceSyncView = useSpaceSyncView(currentSpaceId)
/** Signed out, the control says offline: there is no account sync to report. */
const syncView = computed(() => (online.value ? spaceSyncView.value : null))

const email = computed(() => user.value?.email ?? '')

const baseIcon = computed(() => (online.value ? 'i-iconoven-cloud-check' : 'i-iconoven-cloud-off'))
const icon = computed(() => syncView.value?.icon ?? baseIcon.value)
const label = computed(() => {
  if (!online.value) return t('sync.not_connected')
  return syncView.value?.label ?? t('sync.synced')
})
const iconClass = computed(() => syncView.value?.class)
const buttonTooltip = computed(() => {
  if (!online.value) return t('sync.not_connected')
  return syncView.value?.detail ?? label.value
})

async function handleSignOut() {
  await requestSignOut()
}

function handleSync() {
  if (supabaseConfigured) {
    navigateTo('/auth')
    return
  }
  toast.add({
    title: t('auth.error'),
    description: t('onboarding.sync_error'),
    color: 'error',
    icon: 'i-iconoven-alert-circle'
  })
}
</script>

<template>
  <UiPopover :label="buttonTooltip">
    <UTooltip :text="buttonTooltip">
      <UButton
        variant="ghost"
        color="neutral"
        class="relative w-full text-inverted font-normal justify-start"
        :class="{ ' border border-current!': !isIcon }"
        size="xl"
        :icon="icon"
        :ui="{ leadingIcon: iconClass }"
        :aria-label="label"
      >
        <span v-if="!isIcon">{{ label }}</span>
      </UButton>
    </UTooltip>
    <template #content>
      <div v-if="online" class="space-y-4 w-fit">
        <!-- The account this device is syncing with: the state line above only
             says local or synced. -->
        <p v-if="email" class="font-bold truncate" :title="email">
          {{ email }}
        </p>
        <p class="text-toned">
          {{ syncView?.detail ?? (syncView ? label : $t('sync.online_description')) }}
        </p>
        <UButton
          :label="$t('auth.logout')"
          color="neutral"
          icon="i-iconoven-log-out"
          variant="outline"
          class="w-full"
          size="xl"
          @click="handleSignOut"
        />
      </div>
      <div v-else class="space-y-4 w-min">
        <p class="text-toned">
          {{ $t('sync.offline_description') }}
        </p>
        <UButton
          :label="$t('sync.sync_data')"
          color="primary"
          icon="i-iconoven-refresh"
          class="w-full"
          size="xl"
          @click="handleSync"
        />
      </div>
    </template>
  </UiPopover>
</template>
