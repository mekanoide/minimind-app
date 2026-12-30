<script setup>
import { forgetLastAccount } from '~/services/db'

const dbOps = useDatabase()
const user = useSupabaseUser()
const { openConfirmation } = useConfirmation()
const { deleteAccount } = useAuth()
const { isShared, setMode: setDeviceMode } = useDeviceMode()

const { t, locale, locales, setLocale } = useI18n()

const { exportAllData } = useExportData()
const version = useRuntimeConfig().public.appVersion

// Dialog visibility state
const showPassphraseRotation = ref(false)

function handleSharedDevice(value) {
  setDeviceMode(value ? 'shared' : 'personal')
}

async function handleDeleteData() {
  const confirmation = await openConfirmation({
    title: t('settings.clear_local_data_confirmation'),
    description: t('settings.clear_local_data_description'),
    confirmMessage: t('delete'),
    cancelMessage: t('cancel')
  })
  if (confirmation) {
    // Signed out on a private device, the active DB is the kept account copy:
    // forget it so the reload lands on the local-only DB, not an empty account.
    if (!user.value) forgetLastAccount()
    dbOps.clearLocalDatabase()
  }
}

async function handleExportData() {
  await exportAllData()
}

async function handleDeleteAccount() {
  const confirmation = await openConfirmation({
    title: t('settings.delete_account_confirmation'),
    description: t('settings.delete_account_description'),
    confirmMessage: t('delete'),
    cancelMessage: t('cancel')
  })
  if (confirmation) {
    await deleteAccount()
  }
}
</script>

<template>
  <div class="space-y-4 max-w-4xl mx-auto md:py-8">
    <h1 class="text-2xl font-bold" tabindex="-1" data-page-title>{{ $t('settings.title') }}</h1>
    <section class="space-y-4 rounded-xl border border-default p-4">
      <h2 class="text-xl font-bold">{{ $t('settings.preferences') }}</h2>
      <h3 class="text-lg font-bold">{{ $t('settings.language') }}</h3>
      <ULocaleSelect
        :model-value="locale"
        :locales="Object.values(locales)"
        size="xl"
        @update:model-value="setLocale($event)"
      />
      <h3 class="text-lg font-bold mt-4">{{ $t('settings.color_mode') }}</h3>
      <UColorModeSelect size="xl" color="primary" />
    </section>
    <section class="space-y-4 rounded-xl border border-default p-4">
      <h2 class="text-xl font-bold">{{ $t('settings.legal') }}</h2>
      <div class="flex flex-wrap gap-2">
        <UButton
          variant="outline"
          color="neutral"
          size="xl"
          to="/terms"
          target="_blank"
          :label="$t('terms.short_link')"
        />
        <UButton
          variant="outline"
          color="neutral"
          size="xl"
          to="/privacy"
          target="_blank"
          :label="$t('privacy.short_link')"
        />
        <UButton
          variant="outline"
          color="neutral"
          size="xl"
          to="mailto:hello@minimind.es"
          target="_blank"
          :label="$t('contact')"
        />
      </div>
    </section>
    <section class="space-y-4 rounded-xl border border-default p-4">
      <h2 class="text-xl font-bold">{{ $t('settings.privacy') }}</h2>
      <div class="flex gap-4 items-center">
        <h3 class="font-bold mt-4">{{ $t('settings.shared_device') }}</h3>
        <USwitch
          :model-value="isShared"
          :aria-label="$t('settings.shared_device')"
          @update:model-value="handleSharedDevice"
        />
      </div>
      <p class="text-neutral-700 dark:text-neutral-400">
        {{ $t('settings.shared_device_description') }}
      </p>
    </section>
    <section class="space-y-4 rounded-xl border border-default p-4">
      <h2 class="text-xl font-bold">
        {{ $t('settings.your_data') }}
      </h2>
      <h3 class="font-bold mt-4">{{ $t('settings.clear_local_data') }}</h3>
      <p class="text-neutral-700 dark:text-neutral-400">
        {{ $t('settings.clear_data_description') }}
      </p>
      <UButton
        size="lg"
        variant="outline"
        color="neutral"
        :label="$t('settings.clear_local_data')"
        @click="handleDeleteData"
      />
      <h3 class="font-bold mt-4">{{ $t('settings.export_data') }}</h3>
      <p class="text-neutral-700 dark:text-neutral-400">
        {{ $t('settings.export_data_description') }}
      </p>
      <UButton
        size="lg"
        variant="outline"
        color="neutral"
        :label="$t('settings.export_data')"
        @click="handleExportData"
      />
    </section>
    <section v-if="user" class="space-y-4 rounded-xl border border-default p-4">
      <h2 class="text-xl font-bold">{{ $t('settings.account') }}</h2>

      <h3 class="font-bold mt-4">{{ $t('settings.rotate_passphrase') }}</h3>
      <p class="text-neutral-700 dark:text-neutral-400">
        {{ $t('settings.rotate_passphrase_description') }}
      </p>
      <UButton
        size="lg"
        variant="outline"
        color="neutral"
        :label="$t('settings.rotate_passphrase')"
        @click="showPassphraseRotation = true"
      />
      <!-- Delete account -->
      <h3 class="font-bold mt-4">{{ $t('settings.delete_account') }}</h3>
      <p class="text-neutral-700 dark:text-neutral-400">
        {{ $t('settings.delete_account_description') }}
      </p>
      <UButton
        size="lg"
        variant="outline"
        color="primary"
        :label="$t('settings.delete_account')"
        @click="handleDeleteAccount"
      />
    </section>
    <footer class="space-y-4 text-xs text-neutral-700 dark:text-neutral-400">
      <div>{{ $t('version') }} {{ version }}</div>
      <p>
        {{ $t('settings.typeface') }}:
        <a
          href="https://luciole-vision.com/en/index.html"
          target="_blank"
          rel="noopener noreferrer"
          class="underline"
          >Luciole</a
        >
        — © Laurent Bourcellier &amp; Jonathan Fabreguettes (Perez),
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noopener noreferrer"
          class="underline"
          >CC BY 4.0</a
        >.
      </p>
    </footer>

    <!-- Dialogs -->
    <AccountPassphraseRotationDialog v-model="showPassphraseRotation" />
  </div>
</template>
