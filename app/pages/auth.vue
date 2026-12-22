<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import { generatePassphrase, validatePassphrase } from '~/utils/passphrase'
import {
  authErrorMessage,
  classifyAuthError,
  classifyUnlockError,
  isWrongPassphraseError
} from '~/utils/auth'
import { canUsePersistentStorage } from '~/utils/storage'
import { useClipboardCopy } from '~/composables/useClipboardCopy'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()
const toast = useToast()
const { copy } = useClipboardCopy()
const route = useRoute()
const { begin: beginAuthFlow, end: endAuthFlow } = useAuthFlow()

/**
 * Only internal paths are accepted, so `?redirect=` cannot be used to send the
 * user to another site after signing in.
 */
const redirectTarget = computed(() => {
  const value = route.query.redirect
  if (typeof value !== 'string') return '/documents'
  if (!value.startsWith('/') || value.startsWith('//')) return '/documents'
  return value
})

type Step = 'email' | 'code' | 'noAccount' | 'unlock' | 'noKey' | 'passphrase'

const step = ref<Step>('email')
const isLoading = ref(false)
const storageBlocked = ref(false)

onMounted(() => {
  storageBlocked.value = !canUsePersistentStorage()
})

const email = ref('')
const code = ref('')
const passphraseInput = ref('')
const generatedPassphrase = ref('')
const hasSavedPassphrase = ref(false)
/**
 * The user picked "create account" on the no-account step, so a keyless
 * account after verification is the expected one and needs no second prompt.
 */
const isCreatingAccount = ref(false)

const showMigrationHint = computed(() => step.value === 'email' || step.value === 'code')

function resetFlow() {
  step.value = 'email'
  code.value = ''
  passphraseInput.value = ''
  generatedPassphrase.value = ''
  hasSavedPassphrase.value = false
  isCreatingAccount.value = false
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
  // Ask without creating the account: an address that has none answers
  // `otp_disabled`, so a typo does not silently start an empty account that
  // then holds the email the user wanted for their old one.
  const { error, code: errorCode } = await auth.requestOtp(email.value.trim(), false)
  isLoading.value = false

  if (errorCode === 'otp_disabled') {
    step.value = 'noAccount'
    return
  }
  if (error) {
    showError(error)
    return
  }
  step.value = 'code'
}

/** Retries the OTP request, now allowing GoTrue to create the account. */
async function handleRequestAccountCreation() {
  if (isLoading.value) return

  isLoading.value = true
  const { error } = await auth.requestOtp(email.value.trim(), true)
  isLoading.value = false

  if (error) {
    showError(error)
    return
  }
  isCreatingAccount.value = true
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

    switch (classifyUnlockError(message)) {
      case 'passphrase':
        step.value = 'unlock'
        return
      case 'migrate':
        await navigateTo('/migrate')
        return
      case 'no-key':
        // The account has no wrapped key. The form normally catches this
        // before the OTP is requested, so reaching it here means the account
        // already existed empty (for example, created before that check).
        if (isCreatingAccount.value) {
          try {
            await startPassphraseSetup()
          } catch (e) {
            showError(e)
          }
          return
        }
        step.value = 'noKey'
        return
      default:
        showError(e)
    }
  }
}

/** Generates the passphrase for a brand-new account and opens the save step. */
async function startPassphraseSetup() {
  generatedPassphrase.value = await generatePassphrase()
  hasSavedPassphrase.value = false
  step.value = 'passphrase'
}

/**
 * Creates the passphrase for the keyless account the OTP just signed in, only
 * after the user has confirmed that this is the account they want.
 */
async function handleCreateAccount() {
  if (isLoading.value) return

  isLoading.value = true
  try {
    await startPassphraseSetup()
  } catch (e) {
    showError(e)
  } finally {
    isLoading.value = false
  }
}

/**
 * Abandons the session created by the OTP so the user can try another address
 * without keeping a stray account's session around.
 */
async function handleUseAnotherEmail() {
  if (isLoading.value) return

  isLoading.value = true
  try {
    await auth.discardSession()
    endAuthFlow()
    resetFlow()
  } catch (e) {
    showError(e)
  } finally {
    isLoading.value = false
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
  } catch (e) {
    if (isWrongPassphraseError(e)) {
      showMessage(t('auth.errors.wrong_passphrase'))
    } else {
      showError(e)
    }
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
    showError(e)
  } finally {
    isLoading.value = false
  }
}

async function handleCopyPassphrase() {
  await copy(generatedPassphrase.value, {
    successTitle: t('auth.passphrase_copied')
  })
}

/**
 * Sends the user to the seed migration. Any sign-in session has to go first:
 * `/migrate` treats a signed-in account as already having an account, so it
 * would skip the seed step and never find the old one. With no session the
 * local sign-out is a no-op.
 */
async function handleMigrate() {
  if (isLoading.value) return

  isLoading.value = true
  try {
    await auth.discardSession()
    endAuthFlow()
    await navigateTo('/migrate')
  } catch (e) {
    showError(e)
  } finally {
    isLoading.value = false
  }
}

function showMessage(description: string) {
  toast.add({
    title: t('auth.error'),
    description,
    color: 'error',
    icon: 'i-iconoven-alert-circle'
  })
}

function showError(error: unknown) {
  const detail = authErrorMessage(error)

  switch (classifyAuthError(error)) {
    case 'too_many_requests':
      showMessage(t('auth.errors.too_many_requests'))
      return
    case 'invalid_code':
      showMessage(t('auth.errors.invalid_code'))
      return
    case 'network':
      showMessage(t('auth.errors.network_error'))
      return
    case 'storage':
      showMessage(t('auth.errors.storage_error'))
      return
    default:
      console.error('[auth] Unhandled error:', error)
      showMessage(
        detail
          ? t('auth.errors.unexpected_error', { detail: detail.slice(0, 160) })
          : t('auth.errors.unknown_error')
      )
  }
}
</script>

<template>
  <main class="px-4 py-8 w-full max-w-lg mx-auto">
    <NuxtLink to="/documents" :aria-label="$t('back_home')" :title="$t('back_home')">
      <LogoIcon class="h-12 text-primary mx-auto mb-8" />
    </NuxtLink>

    <section class="space-y-8">
      <h1 class="text-xl font-bold">{{ $t('auth.login') }}</h1>

      <p
        v-if="storageBlocked"
        role="alert"
        class="rounded-xl bg-error/10 p-4 text-sm text-error"
      >
        {{ $t('auth.storage_warning') }}
      </p>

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

      <section
        v-else-if="step === 'noAccount'"
        class="space-y-6"
        aria-labelledby="no-account-title"
      >
        <h2 id="no-account-title" class="text-lg font-bold">
          {{ $t('auth.no_account_title') }}
        </h2>
        <p>{{ $t('auth.no_account_description', { email }) }}</p>
        <UButton
          block
          size="xl"
          :label="$t('auth.new_account')"
          :loading="isLoading"
          @click="handleRequestAccountCreation"
        />
        <UButton
          block
          size="xl"
          variant="outline"
          color="neutral"
          :label="$t('auth.migrate_old_account')"
          icon="i-iconoven-arrow-right"
          :disabled="isLoading"
          @click="handleMigrate"
        />
        <UButton
          block
          size="xl"
          variant="link"
          color="neutral"
          :label="$t('auth.use_other_email')"
          :disabled="isLoading"
          @click="resetFlow"
        />
      </section>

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
        <UButton
          variant="link"
          color="neutral"
          class="w-full justify-center"
          :label="$t('auth.use_other_email')"
          :disabled="isLoading"
          @click="handleUseAnotherEmail"
        />
      </form>

      <section v-else-if="step === 'noKey'" class="space-y-6" aria-labelledby="no-key-title">
        <h2 id="no-key-title" class="text-lg font-bold">
          {{ $t('auth.no_key_title') }}
        </h2>
        <p>{{ $t('auth.no_key_description', { email }) }}</p>
        <UButton
          block
          size="xl"
          :label="$t('auth.create_passphrase')"
          icon="i-iconoven-key"
          :loading="isLoading"
          @click="handleCreateAccount"
        />
        <UButton
          block
          size="xl"
          variant="outline"
          color="neutral"
          :label="$t('auth.migrate_old_account')"
          icon="i-iconoven-arrow-right"
          :disabled="isLoading"
          @click="handleMigrate"
        />
        <UButton
          block
          size="xl"
          variant="link"
          color="neutral"
          :label="$t('auth.use_other_email')"
          :disabled="isLoading"
          @click="handleUseAnotherEmail"
        />
      </section>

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
            icon="i-iconoven-copy"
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
        <UButton
          variant="link"
          color="neutral"
          class="w-full justify-center"
          :label="$t('auth.use_other_email')"
          :disabled="isLoading"
          @click="handleUseAnotherEmail"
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
        icon="i-iconoven-arrow-right"
        @click="handleMigrate"
      />
    </section>
  </main>
</template>
