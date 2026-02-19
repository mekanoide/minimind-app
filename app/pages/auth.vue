<script setup lang="ts">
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

async function handleGenerateSeed() {
  generatedSeed.value = await seed.generateSeed()
  hasSavedSeed.value = false
}

async function handleCopySeed() {
  await navigator.clipboard.writeText(generatedSeed.value)
  toast.add({
    title: t('auth.seed_copied'),
    icon: 'i-tabler-check'
  })
}

watch(seedInput, async (value) => {
  if (value.trim().split(/\s+/).length === 12) {
    isSeedValid.value = await seed.validateSeed(value)
  } else {
    isSeedValid.value = false
  }
})

async function handleAuthenticate(seedPhrase: string) {
  isLoading.value = true
  const { error } = await auth.authenticate(seedPhrase)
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

  if (errorMessage.includes('too many requests')) {
    return t('auth.errors.too_many_requests')
  }
  if (errorMessage.includes('network') || errorMessage.includes('fetch')) {
    return t('auth.errors.network_error')
  }

  return t('auth.errors.unknown_error')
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
            icon="i-tabler-key"
            @click="handleGenerateSeed"
          />
        </div>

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
              icon="i-tabler-copy"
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
          <UTextarea
            v-model="seedInput"
            :placeholder="$t('auth.enter_seed')"
            size="xl"
            :rows="3"
            :maxrows="6"
            class="w-full"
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
            :label="$t('auth.sign_in')"
            :loading="isLoading"
            :disabled="!isSeedValid"
            @click="handleAuthenticate(seedInput)"
          />
        </div>
      </template>
    </UTabs>
  </div>
</template>
