<script setup>
const dbOps = useDatabase()
const { openConfirmation } = useConfirmation()

const { t, locale, locales, setLocale } = useI18n()

const version = useRuntimeConfig().public.appVersion

async function handleDeleteData() {
  const confirmation = await openConfirmation({
    title: t('settings.clear_local_data_confirmation'),
    description: t('settings.clear_local_data_description'),
    confirmMessage: t('delete'),
    cancelMessage: t('cancel')
  })
  if (confirmation) {
    dbOps.clearLocalDatabase()
  }
}

async function handleDeleteAccount() {
  const confirmation = await openConfirmation({
    title: t('settings.delete_account_confirmation'),
    description: t('settings.delete_account_description'),
    confirmMessage: t('delete'),
    cancelMessage: t('cancel')
  })
  if (confirmation) {
    db.deleteAccount()
  }
}
</script>

<template>
  <div class="space-y-12">
    <h1 class="text-2xl font-bold">{{ $t('settings.title') }}</h1>
    <section class="space-y-4">
      <h2 class="text-lg font-semibold">{{ $t('settings.language') }}</h2>
      <ULocaleSelect
        :model-value="locale"
        :locales="Object.values(locales)"
        size="xl"
        @update:model-value="setLocale($event)"
      />
    </section>
    <section>
      <h2 class="text-lg font-semibold">{{ $t('settings.color_mode') }}</h2>
      <UColorModeSelect
        class="mt-4"
        size="xl"
        color="primary"
      />
    </section>
    <section class="space-y-4">
      <h2 class="text-lg font-semibold">
        {{ $t('settings.your_data') }}
      </h2>
      <UButton
        size="xl"
        :label="$t('settings.clear_local_data')"
        @click="handleDeleteData"
      />
    </section>
    <section class="space-y-4">
      <h2 class="text-lg font-semibold">{{ $t('settings.account') }}</h2>
      <UButton
        size="xl"
        :label="$t('settings.delete_account')"
        @click="handleDeleteAccount"
      />
    </section>
    <MuiSeparator />
    <div class="text-xs">{{ $t('version') }} {{ version }}</div>
  </div>
</template>
