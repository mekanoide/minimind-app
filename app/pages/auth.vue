<script setup lang="ts">
import * as z from 'zod'
import type { FormSubmitEvent, AuthFormField } from '@nuxt/ui'

definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
const auth = useAuth()
const user = useSupabaseUser()

const fields: AuthFormField[] = [
  {
    name: 'email',
    label: t('auth.email'),
    placeholder: t('auth.email_placeholder'),
    type: 'email',
    required: true
  },
  {
    name: 'password',
    label: t('auth.password'),
    placeholder: t('auth.password_placeholder'),
    type: 'password',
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

async function handleLoginSubmit(payload: FormSubmitEvent<Schema>) {
  const { error } = await auth.signIn(payload.data.email, payload.data.password)
  if (error) return
  if (user.value) navigateTo('/')
}

async function handleRegisterSubmit(payload: FormSubmitEvent<Schema>) {
  const { data, error } = await auth.signUp(
    payload.data.email,
    payload.data.password
  )
  if (error) return
  navigateTo('/welcome')
  console.log({ data, error })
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
  <div class="py-8 px-4 grid place-items-center">
    <UPageCard class="w-full max-w-lg">
      <LogoComplete class="h-6 text-primary dark:text-primary mx-auto" />
      <UTabs
        :items="tabs"
        variant="link"
      >
        <template #login>
          <UAuthForm
            :schema="schema"
            :title="$t('auth.login')"
            :fields="fields"
            @submit="handleLoginSubmit"
          >
            <template #password-hint>
              <ULink
                to="#"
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
            :fields="fields"
            @submit="handleRegisterSubmit"
          />
        </template>
      </UTabs>
    </UPageCard>
  </div>
</template>
