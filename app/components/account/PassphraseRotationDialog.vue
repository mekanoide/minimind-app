<script setup lang="ts">
import { generatePassphrase } from '~/utils/passphrase'
import { useClipboardCopy } from '../../composables/useClipboardCopy'

const { t } = useI18n()
const toast = useToast()
const auth = useAuth()
const user = useSupabaseUser()
const { rotatePassphrase } = usePassphraseRotation()
const { copy } = useClipboardCopy()

const open = defineModel<boolean>()

const step = ref<'intro' | 'verify' | 'show' | 'progress' | 'done'>('intro')
const code = ref('')
const newPassphrase = ref('')
const hasSavedPassphrase = ref(false)
const isProcessing = ref(false)

const accountEmail = computed(() => user.value?.email ?? '')

function reset() {
  step.value = 'intro'
  code.value = ''
  newPassphrase.value = ''
  hasSavedPassphrase.value = false
  isProcessing.value = false
}

watch(open, (value) => {
  if (!value) reset()
})

function approvalErrorDescription(message: string): string {
  const normalized = message.toLowerCase()
  if (normalized.includes('rate') || normalized.includes('too many')) {
    return t('auth.errors.too_many_requests')
  }
  if (normalized.includes('network') || normalized.includes('fetch')) {
    return t('auth.errors.network_error')
  }
  return t('settings.rotate_passphrase_approval_failed')
}

async function handleRequestApproval() {
  if (isProcessing.value || !accountEmail.value) return

  isProcessing.value = true
  try {
    const { error } = await auth.requestOtp(accountEmail.value, false)
    if (error) {
      toast.add({
        title: t('settings.rotate_passphrase_error'),
        description: approvalErrorDescription(error),
        color: 'error',
        icon: 'i-iconoven-alert-circle'
      })
      return
    }
    code.value = ''
    step.value = 'verify'
  } finally {
    isProcessing.value = false
  }
}

async function handleVerifyCode() {
  if (isProcessing.value) return
  if (code.value.trim().length === 0) {
    toast.add({
      title: t('auth.error'),
      description: t('auth.errors.code_required'),
      color: 'error',
      icon: 'i-iconoven-alert-circle'
    })
    return
  }
  if (!accountEmail.value) return

  isProcessing.value = true
  try {
    const { error } = await auth.verifyOtp(accountEmail.value, code.value.trim())
    if (error) {
      const normalized = error.toLowerCase()
      const invalid =
        normalized.includes('expired') || normalized.includes('invalid')
      toast.add({
        title: t('auth.error'),
        description: invalid
          ? t('auth.errors.invalid_code')
          : approvalErrorDescription(error),
        color: 'error',
        icon: 'i-iconoven-alert-circle'
      })
      return
    }

    // Approved: only now generate the new passphrase locally. Nothing is
    // committed until the user confirms it has been saved.
    newPassphrase.value = await generatePassphrase()
    hasSavedPassphrase.value = false
    code.value = ''
    step.value = 'show'
  } finally {
    isProcessing.value = false
  }
}

async function handleCopy() {
  await copy(newPassphrase.value, {
    successTitle: t('auth.passphrase_copied')
  })
}

function errorDescription(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : ''
  if (message.includes('passphrase_cache_missing')) {
    return t('settings.rotate_passphrase_cache_missing')
  }
  if (message.includes('encryption_key_missing')) {
    return t('settings.rotate_passphrase_session_missing')
  }
  return t('settings.rotate_passphrase_error_description')
}

async function handleConfirm() {
  if (isProcessing.value || !hasSavedPassphrase.value) return

  isProcessing.value = true
  step.value = 'progress'
  try {
    await rotatePassphrase(newPassphrase.value)
    step.value = 'done'
    toast.add({
      title: t('settings.rotate_passphrase_success'),
      icon: 'i-iconoven-check'
    })
  } catch (cause) {
    step.value = 'show'
    toast.add({
      title: t('settings.rotate_passphrase_error'),
      description: errorDescription(cause),
      color: 'error',
      icon: 'i-iconoven-alert-circle'
    })
  } finally {
    isProcessing.value = false
  }
}

function handleClose() {
  open.value = false
}
</script>

<template>
  <UiDialog v-model="open" :title="$t('settings.rotate_passphrase')">
    <div class="space-y-6">
      <template v-if="step === 'intro'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_passphrase_description') }}
        </p>
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_passphrase_warning') }}
        </p>
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_passphrase_other_devices') }}
        </p>
        <UButton
          block
          size="xl"
          :label="$t('settings.rotate_passphrase')"
          :loading="isProcessing"
          @click="handleRequestApproval"
        />
      </template>

      <form v-else-if="step === 'verify'" class="space-y-6" @submit.prevent="handleVerifyCode">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_passphrase_code_sent', { email: accountEmail }) }}
        </p>
        <UFormField name="code" :label="$t('settings.rotate_passphrase_code_label')">
          <UInput
            v-model="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            size="xl"
            class="w-full"
            :placeholder="$t('settings.rotate_passphrase_code_placeholder')"
          />
        </UFormField>
        <UButton
          block
          size="xl"
          type="submit"
          :label="$t('confirm')"
          :loading="isProcessing"
        />
        <UButton
          variant="link"
          color="neutral"
          class="w-full justify-center"
          :label="$t('settings.rotate_passphrase_resend')"
          :disabled="isProcessing"
          @click="handleRequestApproval"
        />
      </form>

      <template v-else-if="step === 'show'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_passphrase_warning') }}
        </p>
        <h3 class="font-bold">{{ $t('settings.rotate_passphrase_new') }}</h3>
        <div class="flex gap-2 justify-center items-center p-4 ring ring-primary rounded-xl">
          <p class="text-xl font-bold text-primary">
            {{ newPassphrase }}
          </p>
          <UButton
            variant="ghost"
            color="primary"
            icon="i-iconoven-copy"
            size="lg"
            :aria-label="$t('auth.copy')"
            @click="handleCopy"
          />
        </div>
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_passphrase_other_devices') }}
        </p>
        <UCheckbox
          v-model="hasSavedPassphrase"
          size="xl"
          :label="$t('auth.saved_passphrase_checkbox')"
        />
        <UButton
          block
          size="xl"
          :label="$t('confirm')"
          :disabled="!hasSavedPassphrase"
          :loading="isProcessing"
          @click="handleConfirm"
        />
      </template>

      <template v-else-if="step === 'progress'">
        <div
          class="flex items-center justify-center gap-3 py-8"
          role="status"
          aria-live="polite"
        >
          <UIcon name="i-iconoven-spinner" class="animate-spin text-2xl" aria-hidden="true" />
          <span>{{ $t('settings.rotate_passphrase_progress') }}</span>
        </div>
      </template>

      <template v-else-if="step === 'done'">
        <p class="text-center py-4">{{ $t('settings.rotate_passphrase_success') }}</p>
        <p class="text-center text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_passphrase_other_devices') }}
        </p>
        <UButton block size="xl" :label="$t('close')" @click="handleClose" />
      </template>
    </div>
  </UiDialog>
</template>
