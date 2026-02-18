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
    slot: 'new' as const,
    label: t('auth.new_account')
  },
  {
    slot: 'existing' as const,
    label: t('auth.existing_account')
  }
]
</script>

<template>
  <div class="px-4 py-8">
    <UPageCard class="w-full max-w-lg mx-auto">
      <NuxtLink to="/" :aria-label="$t('back_home')" :title="$t('back_home')">
        <LogoIcon class="h-12 text-primary mx-auto my-4" />
      </NuxtLink>
      <UTabs :items="tabs" size="xl" variant="pill">
        <template #new>
          <div class="mt-8 space-y-6">
            <h2 class="text-xl font-bold text-center">
              {{ $t('auth.new_account') }}
            </h2>

            <div v-if="!generatedSeed" class="text-center">
              <UButton
                size="xl"
                :label="$t('auth.generate_seed')"
                icon="i-tabler-key"
                @click="handleGenerateSeed"
              />
            </div>

            <template v-else>
              <div
                class="p-4 rounded-lg bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800"
              >
                <p
                  class="text-sm text-yellow-800 dark:text-yellow-200 font-medium"
                >
                  {{ $t('auth.seed_warning') }}
                </p>
              </div>

              <div class="grid grid-cols-3 gap-2">
                <div
                  v-for="(word, index) in generatedSeed.split(' ')"
                  :key="index"
                  class="flex items-center gap-2 p-2 rounded-lg bg-neutral-100 dark:bg-neutral-800"
                >
                  <span class="text-xs text-neutral-400 w-4 text-right">
                    {{ index + 1 }}
                  </span>
                  <span class="font-mono font-medium">{{ word }}</span>
                </div>
              </div>

              <div class="flex justify-center">
                <UButton
                  variant="outline"
                  icon="i-tabler-copy"
                  :label="$t('auth.copy_seed')"
                  @click="handleCopySeed"
                />
              </div>

              <label class="flex items-center gap-2 cursor-pointer">
                <UCheckbox v-model="hasSavedSeed" />
                <span class="text-sm">
                  {{ $t('auth.saved_seed_checkbox') }}
                </span>
              </label>

              <UButton
                block
                size="xl"
                :label="$t('auth.continue')"
                :loading="isLoading"
                :disabled="!hasSavedSeed"
                @click="handleAuthenticate(generatedSeed)"
              />
            </template>
          </div>
        </template>

        <template #existing>
          <div class="mt-8 space-y-6">
            <h2 class="text-xl font-bold text-center">
              {{ $t('auth.existing_account') }}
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
              :label="$t('auth.sign_in')"
              :loading="isLoading"
              :disabled="!isSeedValid"
              @click="handleAuthenticate(seedInput)"
            />
          </div>
        </template>
      </UTabs>
    </UPageCard>
  </div>
</template>
