<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import { generatePassphrase, validatePassphrase } from '~/utils/passphrase'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()
const toast = useToast()
const route = useRoute()
const { begin: beginAuthFlow, end: endAuthFlow } = useAuthFlow()

/**
 * Only internal paths are accepted, so `?redirect=` cannot be used to send the
 * user to another site after signing in.
 */
const redirectTarget = computed(() => {
  const value = route.query.redirect
  if (typeof value !== 'string') return '/'
  if (!value.startsWith('/') || value.startsWith('//')) return '/'
  return value
})

type Step = 'email' | 'code' | 'unlock' | 'passphrase'

const step = ref<Step>('email')
const isLoading = ref(false)

const email = ref('')
const code = ref('')
const passphraseInput = ref('')
const generatedPassphrase = ref('')
const hasSavedPassphrase = ref(false)

const showMigrationHint = computed(() => step.value === 'email' || step.value === 'code')

function resetFlow() {
  step.value = 'email'
  code.value = ''
  passphraseInput.value = ''
  generatedPassphrase.value = ''
  hasSavedPassphrase.value = false
}

function validateEmail(): FormError[] {
  const errors: FormError[] = []
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
    errors.push({ name: 'email', message: t('auth.errors.invalid_email') })
  }
  return errors
}

async function handleSendCode() {
  if (isLoading.value) return
  if (validateEmail().length > 0) {
    showMessage(t('auth.errors.invalid_email'))
    return
  }

  isLoading.value = true
  const { error } = await auth.requestOtp(email.value.trim())
  isLoading.value = false

  if (error) {
    showError(error)
    return
  }
  step.value = 'code'
}

async function handleVerifyCode() {
  if (isLoading.value) return
  if (code.value.trim().length === 0) {
    showMessage(t('auth.errors.code_required'))
    return
  }

  isLoading.value = true
  // From here until the account storage is active, the session exists but the
  // app must not react to it (see `useAuthFlow`).
  beginAuthFlow()
  const { error } = await auth.verifyOtp(email.value.trim(), code.value.trim())

  if (error) {
    isLoading.value = false
    endAuthFlow()
    showError(error)
    return
  }

  await resolveAfterVerification()
  isLoading.value = false
}

async function completeLogin(absorbLocal = false) {
  await auth.activateAccountStorage(absorbLocal)
  // Storage is ready: let the app react to the session again (the full reload
  // below starts from a clean state anyway).
  endAuthFlow()
  // A full reload rebinds every store and live query to the account DB.
  await navigateTo(redirectTarget.value, { external: true })
}

async function resolveAfterVerification() {
  try {
    await auth.unlockAccount()
    await completeLogin()
  } catch (e) {
    const message = (e as { message?: string }).message ?? ''

    if (message.includes('passphrase_required')) {
      step.value = 'unlock'
      return
    }
    if (message.includes('seed_account_requires_conversion')) {
      navigateTo('/migrate')
      return
    }
    if (!message.includes('No wrapped key')) {
      showError(message)
      return
    }

    // No wrapped key yet: this is a brand-new account.
    generatedPassphrase.value = await generatePassphrase()
    hasSavedPassphrase.value = false
    step.value = 'passphrase'
  }
}

async function handleUnlock() {
  if (isLoading.value) return
  if (!(await validatePassphrase(passphraseInput.value))) {
    showMessage(t('auth.errors.invalid_passphrase'))
    return
  }

  isLoading.value = true
  beginAuthFlow()
  try {
    await auth.unlockAccount(passphraseInput.value.trim().toLowerCase())
    await completeLogin()
  } catch {
    showMessage(t('auth.errors.wrong_passphrase'))
  } finally {
    isLoading.value = false
  }
}

async function handleSetupPassphrase() {
  if (isLoading.value || !hasSavedPassphrase.value) return

  isLoading.value = true
  beginAuthFlow()
  try {
    await auth.setupNewAccount(generatedPassphrase.value)
    // First account on this device: copy the anonymous content into it.
    await completeLogin(true)
  } catch (e) {
    showError((e as { message?: string }).message ?? '')
  } finally {
    isLoading.value = false
  }
}

async function handleCopyPassphrase() {
  await navigator.clipboard.writeText(generatedPassphrase.value)
  toast.add({
    title: t('auth.passphrase_copied'),
    icon: 'i-tabler-check'
  })
}

function handleMigrate() {
  navigateTo('/migrate')
}

function showMessage(description: string) {
  toast.add({
    title: t('auth.error'),
    description,
    color: 'error',
    icon: 'i-tabler-alert-circle'
  })
}

function showError(error: unknown) {
  const message =
    typeof error === 'string'
      ? error.toLowerCase()
      : ((error as { message?: string }).message?.toLowerCase() ?? '')

  if (message.includes('rate') || message.includes('too many')) {
    showMessage(t('auth.errors.too_many_requests'))
  } else if (message.includes('expired') || message.includes('invalid')) {
    showMessage(t('auth.errors.invalid_code'))
  } else if (message.includes('network') || message.includes('fetch')) {
    showMessage(t('auth.errors.network_error'))
  } else {
    console.error('[auth] Unhandled error:', error)
    showMessage(t('auth.errors.unknown_error'))
  }
}
</script>

<template>
  <main class="px-4 py-8 w-full max-w-lg mx-auto">
    <NuxtLink to="/" :aria-label="$t('back_home')" :title="$t('back_home')">
      <LogoIcon class="h-12 text-primary mx-auto mb-8" />
    </NuxtLink>

    <section class="space-y-8">
      <h1 class="text-xl font-bold">{{ $t('auth.login') }}</h1>

      <form v-if="step === 'email'" class="space-y-6" novalidate @submit.prevent="handleSendCode">
        <p>{{ $t('auth.login_description') }}</p>
        <UFormField name="email" :label="$t('auth.email')">
          <UInput
            v-model="email"
            type="email"
            inputmode="email"
            autocomplete="email"
            size="xl"
            class="w-full"
            :placeholder="$t('auth.email_placeholder')"
          />
        </UFormField>
        <UButton block size="xl" type="submit" :label="$t('auth.send_code')" :loading="isLoading" />
        <footer class="flex justify-center gap-4">
          <ULink to="/terms" target="_blank" class="text-primary underline">
            {{ $t('terms.link') }}
          </ULink>
          <ULink to="/privacy" target="_blank" class="text-primary underline">
            {{ $t('privacy.link') }}
          </ULink>
        </footer>
      </form>

      <form v-else-if="step === 'code'" class="space-y-6" @submit.prevent="handleVerifyCode">
        <p>{{ $t('auth.code_sent', { email }) }}</p>
        <UFormField name="code" :label="$t('auth.code')">
          <UInput
            v-model="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            size="xl"
            class="w-full"
            :placeholder="$t('auth.code_placeholder')"
          />
        </UFormField>
        <UButton block size="xl" type="submit" :label="$t('auth.verify')" :loading="isLoading" />
        <UButton
          variant="link"
          color="primary"
          class="w-full justify-center"
          :label="$t('auth.use_other_email')"
          @click="resetFlow"
        />
      </form>

      <form v-else-if="step === 'unlock'" class="space-y-6" @submit.prevent="handleUnlock">
        <h2 class="text-lg font-bold">{{ $t('auth.unlock_title') }}</h2>
        <p>{{ $t('auth.unlock_description') }}</p>
        <UFormField name="passphrase" :label="$t('auth.passphrase_label')">
          <UInput
            v-model="passphraseInput"
            size="xl"
            class="w-full"
            :placeholder="$t('auth.passphrase_placeholder')"
          />
        </UFormField>
        <UButton block size="xl" type="submit" :label="$t('auth.unlock')" :loading="isLoading" />
      </form>

      <form
        v-else-if="step === 'passphrase'"
        class="space-y-6"
        @submit.prevent="handleSetupPassphrase"
      >
        <h2 class="text-lg font-bold">{{ $t('auth.passphrase_title') }}</h2>
        <p>{{ $t('auth.passphrase_description') }}</p>
        <div class="flex gap-2 justify-center items-center p-4 ring ring-primary rounded-xl">
          <p class="text-xl font-bold text-primary">
            {{ generatedPassphrase }}
          </p>
          <UButton
            variant="ghost"
            color="primary"
            icon="i-tabler-copy"
            size="lg"
            :aria-label="$t('auth.copy')"
            @click="handleCopyPassphrase"
          />
        </div>
        <label class="flex gap-2 items-center">
          <UCheckbox v-model="hasSavedPassphrase" size="xl" />
          {{ $t('auth.saved_passphrase_checkbox') }}
        </label>
        <UButton
          block
          size="xl"
          type="submit"
          :label="$t('auth.continue')"
          :loading="isLoading"
          :disabled="!hasSavedPassphrase"
        />
      </form>
    </section>

    <section v-if="showMigrationHint" class="mt-12 border-t pt-6 border-default space-y-4">
      <p class="text-sm text-muted">{{ $t('auth.migrate_hint') }}</p>
      <UButton
        block
        size="xl"
        variant="outline"
        color="neutral"
        :label="$t('auth.migrate_old_account')"
        icon="i-tabler-arrow-right"
        @click="handleMigrate"
      />
    </section>
  </main>
</template>
