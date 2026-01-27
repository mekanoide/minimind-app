<script setup lang="ts">
import * as z from 'zod'
import type { FormSubmitEvent, AuthFormField } from '@nuxt/ui'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()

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
  const { error } = await auth.changePassword(payload.data.password)
  if (error) throw error
  navigateTo('/')
}
</script>

<template>
  <div class="py-8 px-4 grid place-items-center">
    <UPageCard class="w-full max-w-lg">
      <LogoIcon class="h-12 text-primary mx-auto my-4" />
      <UAuthForm
        :schema="schema"
        :title="$t('auth.new_password')"
        :description="$t('auth.new_password_description')"
        :fields="fields"
        class="mt-8"
        @submit="handleSubmit"
      >
      </UAuthForm>
    </UPageCard>
  </div>
</template>
