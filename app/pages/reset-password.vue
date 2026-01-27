<script setup lang="ts">
import * as z from 'zod'
import type { FormSubmitEvent, AuthFormField } from '@nuxt/ui'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()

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

async function handleSubmit(payload: FormSubmitEvent<Schema>) {
  isLoading.value = true
  const { error } = await auth.resetPassword(payload.data.email)
  isLoading.value = false
  if (error) throw error
  navigateTo('/reset-confirmed')
}
</script>

<template>
  <div class="py-8 px-4 grid place-items-center">
    <UPageCard class="w-full max-w-lg">
      <LogoIcon class="h-12 text-primary mx-auto my-4" />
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
