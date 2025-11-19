<script lang="ts" setup>
definePageMeta({
  layout: 'headerless'
})
</script>

<template>
  <div class="flex flex-col items-center">
    <LogoComplete class="h-6 my-8 text-primary dark:text-primary" />
    <UPageCard class="w-lg">
      <template #header>
        <h1 class="text-3xl font-bold">{{ $t('auth.welcome.title') }}</h1>
      </template>
      <template #body>
        <p>{{ $t('auth.welcome.description') }}</p>
      </template>
    </UPageCard>
  </div>
</template>

<style scoped></style>
