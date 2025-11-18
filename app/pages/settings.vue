<script setup>
const db = useDatabase()
const { openConfirmation } = useConfirmation()

const { t, locale, locales, setLocale } = useI18n()

const selectedLocale = computed({
  get: () => locale.value,
  set: (value) => setLocale(value)
})

const displayLocales = computed(() => {
  return locales.value.map((item) => {
    return {
      label: item.name,
      value: item.code
    }
  })
})

async function handleDeleteData() {
  const confirmation = await openConfirmation({
    title: t('settings.clear_local_data_confirmation'),
    description: t('settings.clear_local_data_description'),
    confirmMessage: t('delete'),
    cancelMessage: t('cancel')
  })
  if (confirmation) {
    db.clearLocalDatabase()
  }
  /* if (confirmation) console.log('Clearing data...') */
}
</script>

<template>
  <div class="space-y-8">
    <h1 class="text-2xl font-bold">{{ $t('settings.title') }}</h1>
    <section class="space-y-2">
      <h2 class="text-lg font-semibold">{{ $t('settings.language') }}</h2>
      <USelect
        v-model="selectedLocale"
        class="w-full"
        :items="displayLocales"
        :label="false"
      />
    </section>
    <section class="space-y-4">
      <h2 class="text-lg font-semibold">
        {{ $t('settings.clear_local_data') }}
      </h2>
      <p>{{ $t('settings.clear_local_data_description') }}</p>
      <UButton
        :label="$t('settings.clear_data')"
        @click="handleDeleteData"
      />
    </section>
    <section>
      <h2 class="text-lg font-semibold">{{ $t('settings.color_mode') }}</h2>
      <UColorModeSelect
        class="mt-4"
        size="lg"
        color="primary"
      />
    </section>
  </div>
</template>
