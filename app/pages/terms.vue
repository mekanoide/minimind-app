<script setup lang="ts">
definePageMeta({
  layout: 'headerless'
})
</script>

<template>
  <article class="space-y-4 mx-auto w-full max-w-2xl py-8 px-4">
    <LogoIcon class="h-12 text-primary mx-auto mb-8" />
    <h1 class="text-3xl font-bold" tabindex="-1" data-page-title>{{ $t('terms.title') }}</h1>
    <p v-for="(p, index) in $tm('terms.description')" :key="index">
      {{ $rt(p) }}
    </p>
  </article>
</template>
