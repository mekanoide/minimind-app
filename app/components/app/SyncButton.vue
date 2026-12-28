<script lang="ts" setup>
import { isLapsedEntitlement } from '../../services/subscription'

const { requestSignOut } = useLogout()
const { t } = useI18n()
const user = useSupabaseUser()
const spacesStore = useSpacesStore()
const subscription = useSubscriptionStore()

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
const isFreeAccount = computed(
  () => online.value && subscription.loaded && !subscription.hasSyncAccess
)
const isLapsed = computed(
  () => isFreeAccount.value && isLapsedEntitlement(subscription.entitlement)
)
const upgradeLabel = computed(() =>
  isLapsed.value ? t('billing.resubscribe') : t('billing.upgrade')
)
const upgradeDescription = computed(() =>
  isLapsed.value ? t('sync.upgrade_lapsed') : t('sync.upgrade_description')
)
const buttonTooltip = computed(() => {
  if (!online.value) return t('sync.not_connected')
  return syncView.value?.detail ?? label.value
})

async function handleSignOut() {
  await requestSignOut()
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
        <div v-if="isFreeAccount" class="space-y-2">
          <p class="text-toned">{{ upgradeDescription }}</p>
          <p class="font-bold">
            {{ $t('billing.price') }}
            <span class="font-normal text-muted">{{ $t('billing.price_note') }}</span>
          </p>
          <UButton
            :label="upgradeLabel"
            color="primary"
            variant="outline"
            class="w-full"
            size="xl"
            to="/settings#minimind-sync"
          />
        </div>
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
          to="/auth"
        />
      </div>
    </template>
  </UiPopover>
</template>
