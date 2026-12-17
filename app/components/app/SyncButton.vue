<script lang="ts" setup>
const { requestSignOut } = useLogout()
const { t } = useI18n()
const user = useSupabaseUser()
const spacesStore = useSpacesStore()
const { needsMigration, open: openMigration } = useSeedMigration()

const online = computed(() => user.value !== null)
const currentSpaceId = computed(() => spacesStore.currentSpace?.id)
const spaceSyncView = useSpaceSyncView(currentSpaceId)
/** Signed out, the control says offline: there is no account sync to report. */
const syncView = computed(() => (online.value ? spaceSyncView.value : null))

const email = computed(() => user.value?.email ?? '')

const baseIcon = computed(() => (online.value ? 'i-iconoven-cloud-check' : 'i-iconoven-cloud-off'))
const icon = computed(() => syncView.value?.icon ?? baseIcon.value)
const label = computed(() => syncView.value?.label ?? t('sync.sync'))
const iconClass = computed(() => syncView.value?.class)
/** Signed out, the action label is "Sync"; the tooltip says "Offline" instead. */
const buttonTooltip = computed(() => (online.value ? label.value : t('sync.offline')))

async function handleSignOut() {
  await requestSignOut()
}
</script>

<template>
  <UPopover>
    <UTooltip :text="buttonTooltip">
      <UButton
        variant="ghost"
        color="neutral"
        class="text-inverted"
        size="xl"
        :icon="icon"
        :ui="{ leadingIcon: iconClass }"
        :aria-label="label"
      />
    </UTooltip>
    <template #content>
      <div v-if="online" class="space-y-4 max-w-sm">
        <!-- The account this device is syncing with: the state line above only
             says local or synced. -->
        <p v-if="email" class="font-bold truncate" :title="email">
          {{ email }}
        </p>
        <p class="text-toned">
          {{ $t('sync.online_description') }}
        </p>
        <UButton
          v-if="needsMigration"
          :label="$t('settings.convert_account_cta')"
          color="primary"
          icon="i-iconoven-lock"
          variant="outline"
          class="w-full"
          size="xl"
          @click="openMigration"
        />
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
      <div v-else class="space-y-4 max-w-xs">
        <p class="text-neutral-700 dark:text-neutral-400">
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
  </UPopover>
</template>
