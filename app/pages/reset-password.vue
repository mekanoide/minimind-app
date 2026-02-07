<script setup lang="ts">
import * as z from 'zod'
import type { FormSubmitEvent, AuthFormField } from '@nuxt/ui'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()
const toast = useToast()

const isLoading = ref<boolean>(false)

const fields: AuthFormField[] = [
  {
    name: 'email',
    label: t('auth.email'),
    placeholder: t('auth.email_placeholder'),
    type: 'email',
    size: 'xl',
    required: true
  }
]

const schema = z.object({
  email: z.email(t('auth.invalid_email'))
})

type Schema = z.output<typeof schema>

function getAuthErrorMessage(error: unknown): string {
  if (!error) return t('auth.errors.unknown_error')

  const errorMessage =
    (error as { message?: string }).message?.toLowerCase() || ''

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

async function handleSubmit(payload: FormSubmitEvent<Schema>) {
  isLoading.value = true
  const { error } = await auth.resetPassword(payload.data.email)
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

  toast.add({
    title: t('auth.success'),
    description: t('auth.reset_password_confirmed_description'),
    color: 'success',
    icon: 'i-heroicons-check-circle'
  })

  navigateTo('/reset-confirmed')
}
</script>

<template>
  <div class="px-4 py-8">
    <UPageCard class="w-full max-w-lg mx-auto my-8">
      <NuxtLink
        to="/"
        :aria-label="$t('back_home')"
        :title="$t('back_home')"
      >
        <LogoIcon class="h-12 text-primary mx-auto my-4" />
      </NuxtLink>
      <UAuthForm
        :schema="schema"
        :title="$t('auth.reset_password')"
        :description="$t('auth.reset_password_description')"
        :fields="fields"
        :loading="isLoading"
        class="mt-8"
        @submit="handleSubmit"
      />
    </UPageCard>
  </div>
</template>
