<script setup lang="ts">
const { t } = useI18n()
const toast = useToast()
const { generateSeed, validateSeed } = useSeed()
const { rotateSeed } = useSeedRotation()

const open = defineModel<boolean>()

const step = ref<'verify' | 'generate' | 'confirm' | 'progress' | 'done'>('verify')
const currentSeedInput = ref('')
const isCurrentSeedValid = ref(false)
const newSeed = ref('')
const hasSavedNewSeed = ref(false)
const isProcessing = ref(false)
const error = ref<string | null>(null)

watch(currentSeedInput, async (value) => {
  if (value.trim().split(/\s+/).length === 12) {
    isCurrentSeedValid.value = await validateSeed(value)
  } else {
    isCurrentSeedValid.value = false
  }
})

/**
 * Proceeds from verification step to generation step.
 */
async function handleVerified() {
  newSeed.value = await generateSeed()
  hasSavedNewSeed.value = false
  step.value = 'generate'
}

/**
 * Copies the new seed to clipboard.
 */
async function handleCopyNewSeed() {
  await navigator.clipboard.writeText(newSeed.value)
  toast.add({
    title: t('auth.seed_copied'),
    icon: 'i-mingcute-check-line'
  })
}

/**
 * Executes the seed rotation.
 */
async function handleRotate() {
  isProcessing.value = true
  error.value = null
  step.value = 'progress'

  try {
    await rotateSeed(currentSeedInput.value, newSeed.value)
    step.value = 'done'
    toast.add({
      title: t('settings.rotate_seed_success'),
      icon: 'i-mingcute-check-line'
    })
  } catch (e) {
    error.value = (e as Error).message
    step.value = 'generate'
    toast.add({
      title: t('settings.rotate_seed_error'),
      description: error.value,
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
  step.value = 'verify'
  currentSeedInput.value = ''
  isCurrentSeedValid.value = false
  newSeed.value = ''
  hasSavedNewSeed.value = false
  error.value = null
}
</script>

<template>
  <ResponsiveDialog
    v-model="open"
    :title="$t('settings.rotate_seed')"
  >
    <div class="space-y-6">
      <!-- Step 1: Verify current seed -->
      <template v-if="step === 'verify'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_seed_verify_current') }}
        </p>
        <UTextarea
          v-model="currentSeedInput"
          :placeholder="$t('auth.enter_seed')"
          size="xl"
          :rows="3"
          autoresize
        />
        <UButton
          block
          size="xl"
          :label="$t('auth.continue')"
          :disabled="!isCurrentSeedValid"
          @click="handleVerified"
        />
      </template>

      <!-- Step 2: Show new seed -->
      <template v-if="step === 'generate'">
        <p class="text-neutral-700 dark:text-neutral-400">
          {{ $t('settings.rotate_seed_save_warning') }}
        </p>
        <h3 class="font-bold">{{ $t('settings.rotate_seed_new') }}</h3>
        <div class="flex gap-2 justify-center items-center p-4 ring ring-primary rounded-3xl">
          <div class="text-xl font-bold text-primary">
            {{ newSeed }}
          </div>
          <UButton
            variant="ghost"
            color="primary"
            icon="i-mingcute-copy-2-line"
            size="lg"
            :aria-label="$t('auth.copy')"
            @click="handleCopyNewSeed"
          />
        </div>
        <label class="flex gap-2 items-center">
          <UCheckbox v-model="hasSavedNewSeed" size="xl" />
          {{ $t('auth.saved_seed_checkbox') }}
        </label>
        <UButton
          block
          size="xl"
          :label="$t('confirm')"
          :disabled="!hasSavedNewSeed"
          :loading="isProcessing"
          @click="handleRotate"
        />
      </template>

      <!-- Step 3: Progress -->
      <template v-if="step === 'progress'">
        <div class="flex items-center justify-center gap-3 py-8">
          <UIcon name="i-mingcute-loading-line" class="animate-spin text-2xl" />
          <span>{{ $t('settings.rotate_seed_progress') }}</span>
        </div>
      </template>

      <!-- Step 4: Done -->
      <template v-if="step === 'done'">
        <p class="text-center py-4">{{ $t('settings.rotate_seed_success') }}</p>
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
