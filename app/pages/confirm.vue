<script lang="ts" setup>
definePageMeta({
  layout: 'headerless'
})
</script>

<template>
  <div class="flex flex-col items-center">
    <NuxtLink
      to="/"
      :aria-label="$t('back_home')"
      :title="$t('back_home')"
    >
      <LogoIcon class="h-12 text-primary mx-auto my-4" />
    </NuxtLink>
    <UPageCard class="w-lg">
      <template #header>
        <h1 class="text-3xl font-bold">{{ $t('auth.confirm.title') }}</h1>
      </template>
      <template #body>
        <p>{{ $t('auth.confirm.description') }}</p>
      </template>
    </UPageCard>
  </div>
</template>

<style scoped></style>
