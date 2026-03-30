<script setup lang="ts">
const { t } = useI18n()
const toast = useToast()
const { validateSeed } = useSeed()
const { createRecoveryBackup } = useRecovery()

const open = defineModel<boolean>()

const step = ref<'seed' | 'passphrase' | 'done'>('seed')
const seedInput = ref('')
const isSeedValid = ref(false)
const passphrase = ref('')
const passphraseConfirm = ref('')
const isProcessing = ref(false)

const passphraseError = computed(() => {
  if (passphrase.value.length > 0 && passphrase.value.length < 8) {
    return t('settings.recovery_passphrase_too_short')
  }
  if (passphraseConfirm.value.length > 0 && passphrase.value !== passphraseConfirm.value) {
    return t('settings.recovery_passphrase_mismatch')
  }
  return null
})

const canSubmit = computed(() =>
  passphrase.value.length >= 8 &&
  passphrase.value === passphraseConfirm.value &&
  !isProcessing.value
)

watch(seedInput, async (value) => {
  if (value.trim().split(/\s+/).length === 12) {
    isSeedValid.value = await validateSeed(value)
  } else {
    isSeedValid.value = false
  }
})

/**
 * Submits the recovery backup creation.
 */
async function handleSubmit() {
  isProcessing.value = true
  try {
    await createRecoveryBackup(seedInput.value.trim(), passphrase.value)
    step.value = 'done'
    toast.add({
      title: t('settings.recovery_passphrase_set'),
      icon: 'i-mingcute-check-line'
    })
  } catch {
    toast.add({
      title: t('settings.recovery_passphrase_error'),
      color: 'error',
      icon: 'i-mingcute-warning-line'
    })
  } finally {
    isProcessing.value = false
  }
}

/**
 * Resets dialog state when closed.
 */
function handleClose() {
  open.value = false
  step.value = 'seed'
  seedInput.value = ''
  isSeedValid.value = false
  passphrase.value = ''
  passphraseConfirm.value = ''
}
</script>

<template>
  <ResponsiveDialog
    v-model="open"
    :title="$t('settings.recovery_backup')"
  >
    <div class="space-y-6">
      <!-- Step 1: Verify seed -->
      <template v-if="step === 'seed'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_seed_verify_current') }}
        </p>
        <UTextarea
          v-model="seedInput"
          :placeholder="$t('auth.enter_seed')"
          size="xl"
          :rows="3"
          autoresize
        />
        <UButton
          block
          size="xl"
          :label="$t('auth.continue')"
          :disabled="!isSeedValid"
          @click="step = 'passphrase'"
        />
      </template>

      <!-- Step 2: Set passphrase -->
      <template v-if="step === 'passphrase'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.recovery_backup_description') }}
        </p>
        <UTextarea
          v-model="passphrase"
          :placeholder="$t('settings.recovery_passphrase_placeholder')"
          size="xl"
          :rows="2"
          autoresize
          type="password"
        />
        <UTextarea
          v-model="passphraseConfirm"
          :placeholder="$t('settings.recovery_passphrase_confirm')"
          size="xl"
          :rows="2"
          autoresize
          type="password"
        />
        <p v-if="passphraseError" class="text-sm text-red-500">
          {{ passphraseError }}
        </p>
        <UButton
          block
          size="xl"
          :label="$t('confirm')"
          :disabled="!canSubmit"
          :loading="isProcessing"
          @click="handleSubmit"
        />
      </template>

      <!-- Step 3: Done -->
      <template v-if="step === 'done'">
        <p class="text-center py-4">{{ $t('settings.recovery_passphrase_set') }}</p>
        <UButton
          block
          size="xl"
          :label="$t('close')"
          @click="handleClose"
        />
      </template>
    </div>
  </ResponsiveDialog>
</template>
