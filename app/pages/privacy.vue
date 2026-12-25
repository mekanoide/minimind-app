<script setup lang="ts">
definePageMeta({
  layout: 'headerless'
})
</script>

<template>
  <article class="space-y-4 mx-auto w-full max-w-2xl py-8 px-4">
    <LogoIcon class="h-12 text-primary mx-auto mb-8" />
    <h1 class="text-3xl font-bold" tabindex="-1" data-page-title>{{ $t('privacy.title') }}</h1>
    <p v-for="(p, index) in $tm('privacy.description')" :key="index">
      {{ $rt(p) }}
    </p>

    <h2 class="text-xl font-bold pt-4">{{ $t('privacy.data_collected_title') }}</h2>
    <p v-for="(p, index) in $tm('privacy.data_collected')" :key="'dc' + index">
      {{ $rt(p) }}
    </p>

    <h2 class="text-xl font-bold pt-4">{{ $t('privacy.third_parties_title') }}</h2>
    <p v-for="(p, index) in $tm('privacy.third_parties')" :key="'tp' + index">
      {{ $rt(p) }}
    </p>

    <h2 class="text-xl font-bold pt-4">{{ $t('privacy.your_rights_title') }}</h2>
    <p v-for="(p, index) in $tm('privacy.your_rights')" :key="'yr' + index">
      {{ $rt(p) }}
    </p>

    <h2 class="text-xl font-bold pt-4">{{ $t('privacy.retention_title') }}</h2>
    <p>{{ $t('privacy.retention') }}</p>
  </article>
</template>
