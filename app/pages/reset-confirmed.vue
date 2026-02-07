<script setup lang="ts">
definePageMeta({
  layout: 'headerless'
})

const { t } = useI18n()
</script>

<template>
  <div class="px-4 py-8">
    <UPageCard class="w-full max-w-lg mx-auto my-8">
      <div class="space-y-8">
        <NuxtLink
          to="/"
          :aria-label="$t('back_home')"
          :title="$t('back_home')"
        >
          <LogoIcon class="h-12 text-primary mx-auto my-4" />
        </NuxtLink>
        <h1 class="text-3xl font-bold">
          {{ t('auth.reset_password_confirmed') }}
        </h1>
        <p>
          {{ t('auth.reset_password_confirmed_description') }}
        </p>
        <UButton
          to="/auth"
          class="w-full"
          size="xl"
        >
          {{ t('auth.back_to_login') }}
        </UButton>
      </div>
    </UPageCard>
  </div>
</template>
