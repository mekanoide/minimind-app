<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import {
  generatePassphrase,
  validatePassphrase
} from '~/utils/passphrase'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()
const seed = useSeed()
const toast = useToast()

type Mode = 'signin' | 'create'
type Step = 'email' | 'code' | 'unlock' | 'passphrase'

const mode = ref<Mode>('signin')
const step = ref<Step>('email')
const isLoading = ref(false)

const email = ref('')
const code = ref('')
const passphraseInput = ref('')
const generatedPassphrase = ref('')
const hasSavedPassphrase = ref(false)

// Legacy seed sign-in (unconverted accounts).
const seedInput = ref('')
const isSeedValid = ref(false)
const showRecovery = ref(false)
const showLegacySeed = ref(false)

const tabs = computed(() => [
  { label: t('auth.login'), value: 'signin', slot: 'signin' },
  { label: t('auth.new_account'), value: 'create', slot: 'create' }
])

function resetFlow() {
  step.value = 'email'
  code.value = ''
  passphraseInput.value = ''
  generatedPassphrase.value = ''
  hasSavedPassphrase.value = false
}

watch(mode, resetFlow)

watch(seedInput, async (value) => {
  const wordCount = value.trim().split(/\s+/).length
  isSeedValid.value =
    wordCount === 12 ? await seed.validateSeed(value) : false
})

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
  const { error } = await auth.requestOtp(
    email.value.trim(),
    mode.value === 'create'
  )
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
    toast.add({
      title: t('auth.error'),
      description: t('auth.errors.code_required'),
      color: 'error',
      icon: 'i-mingcute-warning-line'
    })
    return
  }

  isLoading.value = true
  const { error } = await auth.verifyOtp(email.value.trim(), code.value.trim())

  if (error) {
    isLoading.value = false
    showError(error)
    return
  }

  await resolveAfterVerification()
  isLoading.value = false
}

async function resolveAfterVerification() {
  const result = await tryUnlock()

  if (result === 'unlocked') {
    navigateTo('/')
    return
  }
  if (result === 'passphrase_required') {
    step.value = 'unlock'
    return
  }
  if (result === 'conversion_required') {
    showMessage(t('auth.conversion_required'))
    return
  }

  // No wrapped key yet: this is a brand-new account.
  generatedPassphrase.value = await generatePassphrase()
  hasSavedPassphrase.value = false
  step.value = 'passphrase'
}

async function tryUnlock(): Promise<
  'unlocked' | 'passphrase_required' | 'conversion_required' | 'error'
> {
  try {
    await auth.unlockAccount()
    return 'unlocked'
  } catch (e) {
    const message = (e as { message?: string }).message ?? ''
    if (message.includes('passphrase_required')) return 'passphrase_required'
    if (message.includes('seed_account_requires_conversion')) {
      return 'conversion_required'
    }
    if (message.includes('No wrapped key')) return 'error'
    showError(message)
    return 'error'
  }
}

async function handleUnlock() {
  if (isLoading.value) return
  if (!(await validatePassphrase(passphraseInput.value))) {
    showMessage(t('auth.errors.invalid_passphrase'))
    return
  }

  isLoading.value = true
  try {
    await auth.unlockAccount(passphraseInput.value.trim().toLowerCase())
    navigateTo('/')
  } catch {
    showMessage(t('auth.errors.wrong_passphrase'))
  } finally {
    isLoading.value = false
  }
}

async function handleSetupPassphrase() {
  if (isLoading.value || !hasSavedPassphrase.value) return

  isLoading.value = true
  try {
    await auth.setupNewAccount(generatedPassphrase.value)
    navigateTo('/')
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
    icon: 'i-mingcute-check-line'
  })
}

async function handleSeedLogin() {
  if (isLoading.value || !isSeedValid.value) return

  isLoading.value = true
  const { error } = await auth.authenticate(seedInput.value, false)
  isLoading.value = false

  if (error) {
    showError(error)
    return
  }
  navigateTo('/')
}

function handleRecoveredSeed(recoveredSeed: string) {
  seedInput.value = recoveredSeed
  isSeedValid.value = true
  handleSeedLogin()
}

function showMessage(description: string) {
  toast.add({
    title: t('auth.error'),
    description,
    color: 'error',
    icon: 'i-mingcute-warning-line'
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
  } else if (message.includes('passphrase_required')) {
    showMessage(t('auth.errors.passphrase_required'))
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

    <UTabs v-model="mode" :items="tabs" size="xl" variant="pill">
      <template #signin>
        <section class="space-y-8 mt-8">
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
            <UButton
              block
              size="xl"
              type="submit"
              :label="$t('auth.send_code')"
              :loading="isLoading"
            />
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
            <UButton
              block
              size="xl"
              type="submit"
              :label="$t('auth.verify')"
              :loading="isLoading"
            />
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
              <UTextarea
                v-model="passphraseInput"
                size="xl"
                :rows="2"
                class="w-full"
                autoresize
                :placeholder="$t('auth.passphrase_placeholder')"
              />
            </UFormField>
            <UButton
              block
              size="xl"
              type="submit"
              :label="$t('auth.unlock')"
              :loading="isLoading"
            />
          </form>
        </section>
      </template>

      <template #create>
        <section class="space-y-8 mt-8">
          <h1 class="text-xl font-bold">{{ $t('auth.new_account') }}</h1>

          <form v-if="step === 'email'" class="space-y-6" novalidate @submit.prevent="handleSendCode">
            <p>{{ $t('auth.new_account_description') }}</p>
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
            <UButton
              block
              size="xl"
              type="submit"
              :label="$t('auth.send_code')"
              :loading="isLoading"
            />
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
            <UButton
              block
              size="xl"
              type="submit"
              :label="$t('auth.verify')"
              :loading="isLoading"
            />
            <UButton
              variant="link"
              color="primary"
              class="w-full justify-center"
              :label="$t('auth.use_other_email')"
              @click="resetFlow"
            />
          </form>

          <form
            v-else-if="step === 'passphrase'"
            class="space-y-6"
            @submit.prevent="handleSetupPassphrase"
          >
            <h2 class="text-lg font-bold">{{ $t('auth.passphrase_title') }}</h2>
            <p>{{ $t('auth.passphrase_description') }}</p>
            <div
              class="flex gap-2 justify-center items-center p-4 ring ring-primary rounded-3xl"
            >
              <p class="text-xl font-bold text-primary">
                {{ generatedPassphrase }}
              </p>
              <UButton
                variant="ghost"
                color="primary"
                icon="i-mingcute-copy-2-line"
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
      </template>
    </UTabs>

    <section class="mt-12 border-t pt-6 border-default">
      <UButton
        variant="link"
        color="neutral"
        class="w-full justify-center"
        :label="$t('auth.legacy_seed_toggle')"
        @click="showLegacySeed = !showLegacySeed"
      />
      <form
        v-if="showLegacySeed"
        class="space-y-6 mt-4"
        @submit.prevent="handleSeedLogin"
      >
        <p class="text-sm">{{ $t('auth.legacy_seed_description') }}</p>
        <UFormField name="seed">
          <UTextarea
            v-model="seedInput"
            :placeholder="$t('auth.enter_seed')"
            size="xl"
            :rows="3"
            :maxrows="6"
            class="w-full"
            autoresize
          />
        </UFormField>
        <UButton
          block
          size="xl"
          type="submit"
          :label="$t('auth.login')"
          :loading="isLoading"
          :disabled="!isSeedValid"
        />
        <UButton
          variant="link"
          color="primary"
          class="w-full justify-center"
          :label="$t('auth.recover')"
          @click="showRecovery = true"
        />
      </form>
    </section>

    <RecoveryDialog v-model="showRecovery" @recovered="handleRecoveredSeed" />
  </main>
</template>
