<script setup lang="ts">
const { t } = useI18n()
const seed = useSeed()
const encryption = useEncryption()
const toast = useToast()

const seedInput = ref('')
const isSeedValid = ref(false)
const isLoading = ref(false)

watch(seedInput, async (value) => {
  if (value.trim().split(/\s+/).length === 12) {
    isSeedValid.value = await seed.validateSeed(value)
  } else {
    isSeedValid.value = false
  }
})

async function handleReauth() {
  isLoading.value = true
  try {
    const { encryptionKey } = await seed.deriveCredentials(seedInput.value)
    await encryption.storeKeyInSession(encryptionKey)
  } catch {
    toast.add({
      title: t('auth.error'),
      description: t('auth.errors.unknown_error'),
      color: 'error',
      icon: 'i-heroicons-exclamation-circle'
    })
  }
  isLoading.value = false
}
</script>

<template>
  <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 px-4">
    <UPageCard class="w-full max-w-md space-y-4">
      <h2 class="text-lg font-bold text-center">
        {{ $t('auth.enter_seed_to_continue') }}
      </h2>
      <UTextarea
        v-model="seedInput"
        :placeholder="$t('auth.enter_seed')"
        size="xl"
        :rows="3"
        autoresize
      />
      <p
        v-if="seedInput.trim() && !isSeedValid"
        class="text-sm text-red-500"
      >
        {{ $t('auth.invalid_seed') }}
      </p>
      <UButton
        block
        size="xl"
        :label="$t('auth.continue')"
        :loading="isLoading"
        :disabled="!isSeedValid"
        @click="handleReauth"
      />
    </UPageCard>
  </div>
</template>
