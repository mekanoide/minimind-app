<script lang="ts" setup>
definePageMeta({
  layout: 'headerless'
})
</script>

<template>
  <div class="py-8 px-4 space-y-4 mx-auto" style="width: min(100%, 80ch)">
    <h1 class="font-bold text-3xl" tabindex="-1" data-page-title>{{ $t('support.title') }}</h1>
    <p v-for="(p, index) in $tm('support.description')" :key="index">
      {{ $rt(p) }}
    </p>
    <UButton
      to="https://ko-fi.com/mekanoide"
      color="primary"
      size="xl"
      target="_blank"
    >
      <LogoKofi class="w-6 h-6" />
      {{ $t('support.support_on_kofi') }}
    </UButton>
  </div>
</template>
