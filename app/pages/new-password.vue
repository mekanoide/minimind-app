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
    name: 'password',
    label: t('auth.password'),
    placeholder: t('auth.password_placeholder'),
    type: 'password',
    size: 'xl',
    required: true
  },
  {
    name: 'confirmPassword',
    label: t('auth.confirm_password'),
    placeholder: t('auth.confirm_password_placeholder'),
    type: 'password',
    size: 'xl',
    required: true
  }
]

const schema = z
  .object({
    password: z
      .string(t('auth.password_required'))
      .min(8, t('auth.password_at_least_8_chars')),
    confirmPassword: z
      .string(t('auth.password_required'))
      .min(8, t('auth.password_at_least_8_chars'))
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: t('auth.passwords_do_not_match'),
    path: ['confirmPassword']
  })

type Schema = z.output<typeof schema>

async function handleSubmit(payload: FormSubmitEvent<Schema>) {
  isLoading.value = true
  const { error } = await auth.changePassword(payload.data.password)
  isLoading.value = false
  if (error) throw error
  navigateTo('/')
}
</script>

<template>
  <div class="px-4 py-8">
    <UPageCard class="w-full max-w-lg mx-auto my-8">
      <LogoIcon class="h-12 text-primary mx-auto my-4" />
      <UAuthForm
        :schema="schema"
        :title="$t('auth.new_password')"
        :description="$t('auth.new_password_description')"
        :loading="isLoading"
        :fields="fields"
        class="mt-8"
        @submit="handleSubmit"
      >
      </UAuthForm>
    </UPageCard>
  </div>
</template>
