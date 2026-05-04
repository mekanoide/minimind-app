<script setup lang="ts">
import type { FormError } from '@nuxt/ui'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()
const seed = useSeed()
const toast = useToast()

const isLoading = ref(false)

// New account state
const generatedSeed = ref('')
const hasSavedSeed = ref(false)

// Existing account state
const seedInput = ref('')
const isSeedValid = ref(false)

// Recovery state
const showRecovery = ref(false)

async function handleGenerateSeed() {
  generatedSeed.value = await seed.generateSeed()
  hasSavedSeed.value = false
}

function validate(): FormError[] {
  const errors: FormError[] = []

  if (seedInput.value.trim().split(/\s+/).length !== 12) {
    errors.push({ name: 'phrase', message: t('auth.invalid_seed') })
  }
  return errors
}

async function handleCopySeed() {
  await navigator.clipboard.writeText(generatedSeed.value)
  toast.add({
    title: t('auth.seed_copied'),
    icon: 'i-mingcute-check-line'
  })
}

watch(seedInput, async (value) => {
  if (value.trim().split(/\s+/).length === 12) {
    isSeedValid.value = await seed.validateSeed(value)
  } else {
    isSeedValid.value = false
  }
})

async function handleAuthenticate(seedPhrase: string, allowSignUp = true) {
  if (isLoading.value) return
  isLoading.value = true
  const { error } = await auth.authenticate(seedPhrase, allowSignUp)
  isLoading.value = false

  if (error) {
    toast.add({
      title: t('auth.error'),
      description: getAuthErrorMessage(error),
      color: 'error',
      icon: 'i-heroicons-exclamation-circle'
    })
    return
  }

  navigateTo('/')
}

function getAuthErrorMessage(error: unknown): string {
  if (!error) return t('auth.errors.unknown_error')

  const errorMessage =
    (error as { message?: string }).message?.toLowerCase() || ''

  if (errorMessage.includes('invalid_phrase')) {
    return t('auth.errors.invalid_phrase')
  }
  if (errorMessage.includes('too many requests')) {
    return t('auth.errors.too_many_requests')
  }
  if (errorMessage.includes('network') || errorMessage.includes('fetch')) {
    return t('auth.errors.network_error')
  }
  if (errorMessage.includes('email not confirmed')) {
    return t('auth.errors.email_not_confirmed')
  }
  if (errorMessage.includes('key_unwrap_failed')) {
    return t('auth.errors.key_unwrap_failed')
  }
  if (errorMessage.includes('seed_mismatch')) {
    return t('auth.errors.seed_mismatch')
  }

  console.error('[auth] Unhandled error:', error)
  return t('auth.errors.unknown_error')
}

/**
 * Handles a recovered seed from the RecoveryDialog.
 * Auto-fills the login form and authenticates.
 */
function handleRecoveredSeed(recoveredSeed: string) {
  seedInput.value = recoveredSeed
  isSeedValid.value = true
  handleAuthenticate(recoveredSeed)
}

const tabs = [
  {
    slot: 'existing' as const,
    label: t('auth.login')
  },
  {
    slot: 'new' as const,
    label: t('auth.new_account')
  }
]
</script>

<template>
  <div class="px-4 py-8 w-full max-w-lg mx-auto">
    <NuxtLink to="/" :aria-label="$t('back_home')" :title="$t('back_home')">
      <LogoIcon class="h-12 text-primary mx-auto mb-8" />
    </NuxtLink>
    <UTabs :items="tabs" size="xl" variant="pill">
      <template #new>
        <h2 class="text-xl font-bold mt-8 mb-2">
          {{ $t('auth.new_account') }}
        </h2>
        <!-- Generate seed -->
        <div v-if="!generatedSeed" class="space-y-8">
          <p>
            {{ $t('auth.new_account_description') }}
          </p>
          <UButton
            size="xl"
            color="primary"
            variant="solid"
            class="w-full"
            :label="$t('auth.generate_phrase')"
            icon="i-mingcute-key-2-line"
            @click="handleGenerateSeed"
          />
          <footer class="flex justify-center gap-4">
            <ULink to="/terms" target="_blank" class="text-primary underline">
              {{ $t('terms.link') }}
            </ULink>
            <ULink to="/privacy" target="_blank" class="text-primary underline">
              {{ $t('privacy.link') }}
            </ULink>
          </footer>
        </div>
        <!-- Copy seed -->
        <div v-else class="space-y-8">
          <p>
            {{ $t('auth.seed_warning') }}
          </p>
          <div
            class="flex gap-2 justify-center items-center p-4 ring ring-primary rounded-3xl"
          >
            <div class="text-xl font-bold text-primary">
              {{ generatedSeed }}
            </div>

            <UButton
              variant="ghost"
              color="primary"
              icon="i-mingcute-copy-2-line"
              size="lg"
              :aria-label="$t('auth.copy')"
              @click="handleCopySeed"
            />
          </div>
          <label class="flex gap-2 items-center">
            <UCheckbox v-model="hasSavedSeed" size="xl" />
            {{ $t('auth.saved_seed_checkbox') }}
          </label>
          <UButton
            block
            size="xl"
            :label="$t('auth.continue')"
            :loading="isLoading"
            :disabled="!hasSavedSeed"
            @click="handleAuthenticate(generatedSeed)"
          />
        </div>
      </template>
      <template #existing>
        <h2 class="text-xl font-bold mt-8 mb-2">
          {{ $t('auth.login') }}
        </h2>
        <div class="space-y-8">
          <p>{{ $t('auth.login_description') }}</p>
          <UForm
            autocomplete="off"
            :validate="validate"
            @submit="handleAuthenticate(seedInput, false)"
          >
            <UFormField name="phrase">
              <UTextarea
                v-model="seedInput"
                :placeholder="$t('auth.enter_seed')"
                size="xl"
                :rows="3"
                :maxrows="6"
                class="w-full"
                autoresize
                @keydown.enter="handleAuthenticate(seedInput, false)"
              />
            </UFormField>
            <UButton
              block
              size="xl"
              type="submit"
              class="mt-8"
              :label="$t('auth.login')"
              :loading="isLoading"
              :disabled="!isSeedValid"
            />
          </UForm>
          <UButton
            variant="link"
            color="primary"
            class="mt-4 w-full justify-center"
            :label="$t('auth.recover')"
            @click="showRecovery = true"
          />
        </div>
      </template>
    </UTabs>

    <!-- Recovery dialog -->
    <RecoveryDialog v-model="showRecovery" @recovered="handleRecoveredSeed" />
  </div>
</template>
