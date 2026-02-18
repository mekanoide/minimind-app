<script setup lang="ts">
import * as z from 'zod'
import type { FormSubmitEvent, AuthFormField } from '@nuxt/ui'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()
const encryption = useEncryption()
const toast = useToast()

const isLoginLoading = ref(false)
const isRegisterLoading = ref(false)

const fields: AuthFormField[] = [
  {
    name: 'email',
    label: t('auth.email'),
    placeholder: t('auth.email_placeholder'),
    type: 'email',
    size: 'xl',
    required: true
  },
  {
    name: 'password',
    label: t('auth.password'),
    placeholder: t('auth.password_placeholder'),
    type: 'password',
    size: 'xl',
    required: true
  }
]

const schema = z.object({
  email: z.email(t('auth.invalid_email')),
  password: z
    .string(t('auth.password_required'))
    .min(8, t('auth.password_at_least_8_chars'))
})

type Schema = z.output<typeof schema>

/**
 * Maps Supabase error messages to translated messages.
 *
 * @param {unknown} error The error object from Supabase.
 * @returns {string} The translated error message.
 */
function getAuthErrorMessage(error: unknown): string {
  if (!error) return t('auth.errors.unknown_error')

  const errorMessage =
    (error as { message?: string }).message?.toLowerCase() || ''

  // Map Supabase error messages to translated messages
  if (
    errorMessage.includes('invalid login credentials') ||
    errorMessage.includes('invalid credentials')
  ) {
    return t('auth.errors.invalid_credentials')
  }
  if (errorMessage.includes('email not confirmed')) {
    return t('auth.errors.email_not_confirmed')
  }
  if (errorMessage.includes('user not found')) {
    return t('auth.errors.user_not_found')
  }
  if (errorMessage.includes('password') && errorMessage.includes('weak')) {
    return t('auth.errors.weak_password')
  }
  if (
    errorMessage.includes('already registered') ||
    errorMessage.includes('already exists')
  ) {
    return t('auth.errors.email_already_in_use')
  }
  if (errorMessage.includes('too many requests')) {
    return t('auth.errors.too_many_requests')
  }
  if (errorMessage.includes('network') || errorMessage.includes('fetch')) {
    return t('auth.errors.network_error')
  }

  return t('auth.errors.unknown_error')
}

/**
 * Handles login form submission.
 *
 * @param {FormSubmitEvent<Schema>} payload The form data.
 * @returns {Promise<void>} A promise resolving when the login operation is complete.
 * @throws {Error} If there is an error signing in the user.
 */
async function handleLoginSubmit(payload: FormSubmitEvent<Schema>) {
  isLoginLoading.value = true
  const { error } = await auth.signIn(payload.data.email, payload.data.password)

  if (error) {
    isLoginLoading.value = false
    toast.add({
      title: t('auth.error'),
      description: getAuthErrorMessage(error),
      color: 'error',
      icon: 'i-heroicons-exclamation-circle'
    })
    return
  }

  // Recover encryption key, or set up encryption on first login
  await encryption
    .recoverEncryptionKey(payload.data.password)
    .catch((e: Error) => {
      if (e.message === 'Encryption key not found') {
        return encryption.setupEncryption(payload.data.password)
      }
      throw e
    })

  isLoginLoading.value = false
  navigateTo('/')
}

/**
 * Handles register form submission.
 *
 * @param {FormSubmitEvent<Schema>} payload The form data.
 * @returns {Promise<void>} A promise resolving when the register operation is complete.
 * @throws {Error} If there is an error signing up the user.
 */
async function handleRegisterSubmit(payload: FormSubmitEvent<Schema>) {
  isRegisterLoading.value = true
  const { error } = await auth.signUp(payload.data.email, payload.data.password)
  isRegisterLoading.value = false

  if (error) {
    toast.add({
      title: t('auth.error'),
      description: getAuthErrorMessage(error),
      color: 'error',
      icon: 'i-heroicons-exclamation-circle'
    })
    return
  }
  navigateTo('/confirm')
}

const tabs = [
  {
    slot: 'login' as const,
    label: t('auth.login')
  },
  {
    slot: 'register' as const,
    label: t('auth.register')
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
        <template #login>
          <UAuthForm
            :schema="schema"
            :title="$t('auth.login')"
            :fields="fields"
            :loading="isLoginLoading"
            class="mt-8"
            @submit="handleLoginSubmit"
          >
            <template #password-hint>
              <ULink
                to="/reset-password"
                class="text-primary font-medium"
                tabindex="-1"
              >
                {{ $t('auth.forgot_password') }}
              </ULink>
            </template>
          </UAuthForm>
        </template>
        <template #register>
          <UAuthForm
            :schema="schema"
            :title="$t('auth.register')"
            :description="$t('auth.description')"
            :fields="fields"
            :loading="isRegisterLoading"
            class="mt-8"
            @submit="handleRegisterSubmit"
          />
        </template>
      </UTabs>
    </UPageCard>
  </div>
</template>
