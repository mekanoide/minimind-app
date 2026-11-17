<script setup lang="ts">
import { generatePassphrase } from '~/utils/passphrase'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const toast = useToast()
const auth = useAuth()
const seed = useSeed()
const supabase = useSupabaseClient()
const user = useSupabaseUser()
const { refresh, dismiss } = useSeedMigration()

type Step =
  | 'loading'
  | 'seed'
  | 'email'
  | 'confirm'
  | 'passphrase'
  | 'done'
  | 'not-needed'

const step = ref<Step>('loading')
const needsSeed = ref(true)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)

const seedInput = ref('')
const isSeedValid = ref(false)
const showRecovery = ref(false)

const email = ref('')
const code = ref('')
const generatedPassphrase = ref('')
const hasSavedPassphrase = ref(false)

const stepperItems = computed(() => [
  ...(needsSeed.value
    ? [{ value: 'seed', label: t('migration.step_seed') }]
    : []),
  { value: 'email', label: t('migration.step_email') },
  { value: 'confirm', label: t('migration.step_confirm') },
  { value: 'passphrase', label: t('migration.step_passphrase') }
])

const activeStepIndex = computed(() => {
  const value = step.value === 'done' ? 'passphrase' : step.value
  return stepperItems.value.findIndex((item) => item.value === value)
})

onMounted(initialize)

watch(seedInput, async (value) => {
  isSeedValid.value =
    value.trim().split(/\s+/).length === 12
      ? await seed.validateSeed(value)
      : false
})

async function initialize() {
  const { data } = await supabase.auth.getUser()
  const hasSession = !!data.user

  if (hasSession && (await auth.isSeedAccount())) {
    needsSeed.value = false
    step.value = 'email'
    return
  }

  if (hasSession) {
    step.value = 'not-needed'
    return
  }

  needsSeed.value = true
  step.value = 'seed'
}

async function handleSeedLogin() {
  if (isLoading.value || !isSeedValid.value) return

  isLoading.value = true
  errorMessage.value = null
  try {
    const { error } = await auth.authenticate(seedInput.value, false)
    if (error) {
      showError(error)
      return
    }
    if (!(await auth.isSeedAccount())) {
      errorMessage.value = t('migration.errors.already_converted')
      return
    }
    step.value = 'email'
  } finally {
    isLoading.value = false
  }
}

function handleRecoveredSeed(recoveredSeed: string) {
  seedInput.value = recoveredSeed
  isSeedValid.value = true
  handleSeedLogin()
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
  const { error } = await auth.requestEmailChange(
    email.value.trim(),
    `${window.location.origin}/migrate`
  )
  isLoading.value = false

  if (error) {
    console.error('[migration] email change failed:', error)
    errorMessage.value = /already|registered|exists/i.test(error)
      ? t('migration.errors.email_taken')
      : t('migration.errors.email_change_failed')
    return
  }
  step.value = 'confirm'
}

async function handleConfirmCode() {
  if (isLoading.value) return
  errorMessage.value = null

  const token = code.value.replace(/\s/g, '')
  if (!/^\d{6}$/.test(token)) {
    errorMessage.value = t('migration.errors.code_invalid')
    return
  }

  isLoading.value = true
  const { error } = await auth.confirmEmailChange(email.value.trim(), token)
  isLoading.value = false

  if (error) {
    errorMessage.value = t('migration.errors.code_rejected')
    return
  }

  await afterEmailConfirmed()
}

/** Shared tail of both confirmation paths: refresh the session, then the
 * passphrase step. The token still carries the derived address until then. */
async function afterEmailConfirmed() {
  await supabase.auth.refreshSession()
  generatedPassphrase.value = await generatePassphrase()
  hasSavedPassphrase.value = false
  step.value = 'passphrase'
}

async function handleCheckConfirmed() {
  if (isLoading.value) return
  errorMessage.value = null
  isLoading.value = true

  const state = await auth.emailChangeState(email.value.trim())
  isLoading.value = false
  if (state !== 'confirmed') {
    errorMessage.value =
      state === 'pending'
        ? t('migration.errors.change_pending')
        : t('migration.errors.not_confirmed')
    return
  }

  await afterEmailConfirmed()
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
    console.error('[migration] finalize failed:', e)
    errorMessage.value = t('migration.errors.finalize_failed')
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

async function handleContinueLater() {
  dismiss()
  await navigateTo('/')
}

async function handleContinueLocally() {
  isLoading.value = true
  try {
    // Signing out on a shared device deletes the account DB: go through the
    // guard so pending changes are synced, exported or explicitly discarded.
    const logout = useLogout()
    await logout.requestSignOut()
    if (!logout.open.value) await navigateTo('/')
  } finally {
    isLoading.value = false
  }
}

function showError(error: unknown) {
  const message =
    typeof error === 'string'
      ? error.toLowerCase()
      : ((error as { message?: string }).message?.toLowerCase() ?? '')

  if (message.includes('rate') || message.includes('too many')) {
    errorMessage.value = t('auth.errors.too_many_requests')
  } else if (message.includes('network') || message.includes('fetch')) {
    errorMessage.value = t('auth.errors.network_error')
  } else if (message.includes('invalid_phrase')) {
    errorMessage.value = t('auth.errors.invalid_phrase')
  } else {
    console.error('[migration] Unhandled error:', error)
    errorMessage.value = t('migration.errors.seed_failed')
  }
}
</script>

<template>
  <main class="px-4 py-8 w-full max-w-lg mx-auto">
    <NuxtLink to="/" :aria-label="$t('back_home')" :title="$t('back_home')">
      <LogoIcon class="h-12 text-primary mx-auto mb-8" />
    </NuxtLink>

    <section v-if="step === 'loading'" class="flex justify-center py-16">
      <UIcon name="i-mingcute-loading-line" class="animate-spin text-2xl" />
    </section>

    <section v-else-if="step === 'not-needed'" class="space-y-6">
      <h1 class="text-xl font-bold">{{ $t('migration.not_needed_title') }}</h1>
      <p>{{ $t('migration.not_needed_description') }}</p>
      <UButton block size="xl" to="/" :label="$t('migration.go_to_app')" />
    </section>

    <section v-else-if="step === 'done'" class="space-y-6">
      <h1 class="text-xl font-bold">{{ $t('migration.done_title') }}</h1>
      <p>{{ $t('migration.done_description') }}</p>
      <UButton block size="xl" to="/" :label="$t('migration.go_to_app')" />
    </section>

    <section v-else class="space-y-8">
      <header class="space-y-2">
        <h1 class="text-xl font-bold">{{ $t('migration.title') }}</h1>
        <p class="text-sm text-muted">{{ $t('migration.description') }}</p>
      </header>

      <ol
        class="flex flex-wrap gap-3 text-sm"
        :aria-label="$t('migration.steps_label')"
      >
        <li
          v-for="(item, index) in stepperItems"
          :key="item.value"
          class="flex items-center gap-2"
          :aria-current="index === activeStepIndex ? 'step' : undefined"
        >
          <span
            class="inline-flex items-center justify-center size-6 rounded-full"
            :class="[
              index < activeStepIndex
                ? 'bg-primary text-inverted'
                : index === activeStepIndex
                  ? 'ring-2 ring-primary text-primary font-bold'
                  : 'bg-elevated text-muted'
            ]"
          >
            {{ index + 1 }}
          </span>
          <span :class="index === activeStepIndex ? 'font-bold' : 'text-muted'">
            {{ item.label }}
          </span>
        </li>
      </ol>

      <p v-if="errorMessage" role="alert" class="text-sm text-error">
        {{ errorMessage }}
      </p>

      <form
        v-if="step === 'seed'"
        class="space-y-6"
        @submit.prevent="handleSeedLogin"
      >
        <p>{{ $t('migration.seed_description') }}</p>
        <UFormField name="seed" :label="$t('migration.seed_label')">
          <UTextarea
            v-model="seedInput"
            :placeholder="$t('migration.seed_placeholder')"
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
          :label="$t('migration.seed_continue')"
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

      <form
        v-else-if="step === 'email'"
        class="space-y-6"
        novalidate
        @submit.prevent="handleRequestEmailChange"
      >
        <p>{{ $t('migration.email_description') }}</p>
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
          :label="$t('migration.email_continue')"
          :loading="isLoading"
        />
      </form>

      <div v-else-if="step === 'confirm'" class="space-y-6">
        <p>{{ $t('migration.confirm_description', { email }) }}</p>
        <form class="space-y-4" @submit.prevent="handleConfirmCode">
          <UInput
            v-model="code"
            size="xl"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            class="w-full"
            :placeholder="'000000'"
            :aria-label="$t('migration.confirm_code_label')"
            :ui="{ base: 'text-center text-2xl tracking-[0.4em] font-mono' }"
          />
          <UButton
            type="submit"
            block
            size="xl"
            :label="$t('migration.confirm_code')"
            :loading="isLoading"
            :disabled="code.replace(/\s/g, '').length !== 6"
          />
        </form>
        <UButton
          variant="link"
          color="neutral"
          block
          :label="$t('migration.confirm_check')"
          @click="handleCheckConfirmed"
        />
        <UButton
          variant="link"
          color="primary"
          class="w-full justify-center"
          :label="$t('migration.email_change')"
          @click="step = 'email'"
        />
      </div>

      <form
        v-else-if="step === 'passphrase'"
        class="space-y-6"
        @submit.prevent="handleFinalize"
      >
        <p>{{ $t('migration.passphrase_description') }}</p>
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
          :label="$t('migration.finish')"
          :loading="isLoading"
          :disabled="!hasSavedPassphrase"
        />
      </form>

      <footer class="border-t pt-4 border-default space-y-2">
        <UButton
          variant="link"
          color="neutral"
          class="w-full justify-center"
          :label="$t('migration.continue_later')"
          :disabled="isLoading"
          @click="handleContinueLater"
        />
        <UButton
          v-if="user"
          variant="link"
          color="neutral"
          class="w-full justify-center"
          :label="$t('migration.continue_locally')"
          :disabled="isLoading"
          @click="handleContinueLocally"
        />
      </footer>
    </section>

    <RecoveryDialog v-model="showRecovery" @recovered="handleRecoveredSeed" />
  </main>
</template>
