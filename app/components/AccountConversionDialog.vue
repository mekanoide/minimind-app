<script setup lang="ts">
import { generatePassphrase } from '~/utils/passphrase'

const { t } = useI18n()
const toast = useToast()
const auth = useAuth()
const { isOpen, refresh } = useConversionPrompt()

type Step = 'email' | 'confirm' | 'passphrase' | 'done'

const step = ref<Step>('email')
const email = ref('')
const generatedPassphrase = ref('')
const hasSavedPassphrase = ref(false)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)

watch(isOpen, (open) => {
  if (open) reset()
})

function reset() {
  step.value = 'email'
  email.value = ''
  generatedPassphrase.value = ''
  hasSavedPassphrase.value = false
  isLoading.value = false
  errorMessage.value = null
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

async function handleRequestEmailChange() {
  if (isLoading.value) return
  errorMessage.value = null

  if (!isValidEmail(email.value)) {
    errorMessage.value = t('auth.errors.invalid_email')
    return
  }

  isLoading.value = true
  const { error } = await auth.requestEmailChange(email.value.trim())
  isLoading.value = false

  if (error) {
    errorMessage.value = /already|registered|exists/i.test(error)
      ? t('settings.convert_email_taken')
      : t('settings.convert_email_error')
    return
  }
  step.value = 'confirm'
}

async function handleCheckConfirmed() {
  if (isLoading.value) return
  errorMessage.value = null
  isLoading.value = true

  const confirmed = await auth.isEmailConfirmed(email.value.trim())
  isLoading.value = false

  if (!confirmed) {
    errorMessage.value = t('settings.convert_email_not_confirmed')
    return
  }

  generatedPassphrase.value = await generatePassphrase()
  hasSavedPassphrase.value = false
  step.value = 'passphrase'
}

async function handleFinalize() {
  if (isLoading.value || !hasSavedPassphrase.value) return
  errorMessage.value = null
  isLoading.value = true

  try {
    await auth.finalizeConversion(generatedPassphrase.value)
    await refresh()
    step.value = 'done'
  } catch (e) {
    console.error('[account-conversion] finalize failed:', e)
    errorMessage.value = t('settings.convert_finalize_error')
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

async function handleContinueLocally() {
  isLoading.value = true
  try {
    await auth.signOut()
    isOpen.value = false
    await navigateTo('/')
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <ResponsiveDialog
    v-model="isOpen"
    :title="$t('settings.convert_account')"
    dismissible
  >
    <div class="space-y-6">
      <p v-if="errorMessage" class="text-sm text-error" role="alert">
        {{ errorMessage }}
      </p>

      <template v-if="step === 'email'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.convert_email_description') }}
        </p>
        <form class="space-y-4" novalidate @submit.prevent="handleRequestEmailChange">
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
            :label="$t('settings.convert_email_request')"
            :loading="isLoading"
          />
        </form>
        <UButton
          variant="link"
          color="neutral"
          class="w-full justify-center"
          :label="$t('settings.convert_continue_locally')"
          :disabled="isLoading"
          @click="handleContinueLocally"
        />
      </template>

      <template v-else-if="step === 'confirm'">
        <p>{{ $t('settings.convert_email_sent', { email }) }}</p>
        <UButton
          block
          size="xl"
          :label="$t('settings.convert_email_check')"
          :loading="isLoading"
          @click="handleCheckConfirmed"
        />
        <UButton
          variant="link"
          color="primary"
          class="w-full justify-center"
          :label="$t('settings.convert_email_change')"
          @click="step = 'email'"
        />
        <UButton
          variant="link"
          color="neutral"
          class="w-full justify-center"
          :label="$t('settings.convert_continue_locally')"
          :disabled="isLoading"
          @click="handleContinueLocally"
        />
      </template>

      <template v-else-if="step === 'passphrase'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.convert_passphrase_description') }}
        </p>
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
          :label="$t('settings.convert_finish')"
          :disabled="!hasSavedPassphrase"
          :loading="isLoading"
          @click="handleFinalize"
        />
      </template>

      <template v-else>
        <p class="text-center py-4">{{ $t('settings.convert_done') }}</p>
        <UButton
          block
          size="xl"
          :label="$t('close')"
          @click="isOpen = false"
        />
      </template>
    </div>
  </ResponsiveDialog>
</template>
