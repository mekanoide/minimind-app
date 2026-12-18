<script setup lang="ts">
import { useClipboardCopy } from '../../composables/useClipboardCopy'

const { t } = useI18n()
const toast = useToast()
const { recoverSeed } = useRecovery()
const { copy } = useClipboardCopy()

const open = defineModel<boolean>()

const emit = defineEmits<{
  recovered: [seed: string]
}>()

const step = ref<'input' | 'found'>('input')
const passphrase = ref('')
const recoveredSeed = ref('')
const isProcessing = ref(false)

/**
 * Attempts to recover the seed from the passphrase.
 */
async function handleRecover() {
  isProcessing.value = true
  try {
    const seed = await recoverSeed(passphrase.value)
    if (seed) {
      recoveredSeed.value = seed
      step.value = 'found'
    } else {
      toast.add({
        title: t('auth.recovery_not_found'),
        color: 'error',
        icon: 'i-iconoven-alert-circle'
      })
    }
  } catch {
    toast.add({
      title: t('auth.recovery_error'),
      color: 'error',
      icon: 'i-iconoven-alert-circle'
    })
  } finally {
    isProcessing.value = false
  }
}

/**
 * Copies the recovered seed to clipboard.
 */
async function handleCopySeed() {
  await copy(recoveredSeed.value, { successTitle: t('auth.seed_copied') })
}

/**
 * Proceeds to login with the recovered seed.
 */
function handleProceed() {
  emit('recovered', recoveredSeed.value)
  handleClose()
}

/**
 * Resets dialog state when closed.
 */
function handleClose() {
  open.value = false
  step.value = 'input'
  passphrase.value = ''
  recoveredSeed.value = ''
}
</script>

<template>
  <UiDialog v-model="open" :title="$t('auth.recover')">
    <div class="space-y-6">
      <!-- Step 1: Enter passphrase -->
      <template v-if="step === 'input'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('auth.recover_description') }}
        </p>
        <UTextarea
          v-model="passphrase"
          :placeholder="$t('auth.recovery_passphrase_placeholder')"
          size="xl"
          :rows="2"
          autoresize
        />
        <UButton
          block
          size="xl"
          :label="$t('auth.recover')"
          :disabled="passphrase.length < 1"
          :loading="isProcessing"
          @click="handleRecover"
        />
      </template>

      <!-- Step 2: Seed recovered -->
      <template v-if="step === 'found'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('auth.recovery_found') }}
        </p>
        <div class="flex gap-2 justify-center items-center p-4 ring ring-primary rounded-xl">
          <div class="text-xl font-bold text-primary">
            {{ recoveredSeed }}
          </div>
          <UButton
            variant="ghost"
            color="primary"
            icon="i-iconoven-copy"
            size="lg"
            :aria-label="$t('auth.copy')"
            @click="handleCopySeed"
          />
        </div>
        <UButton block size="xl" :label="$t('auth.sign_in')" @click="handleProceed" />
      </template>
    </div>
  </UiDialog>
</template>
