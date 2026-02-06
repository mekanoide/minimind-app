<script lang="ts" setup>
definePageMeta({
  layout: 'document'
})
</script>

<template>
  <div>
    <h1 class="font-bold text-3xl">{{ $t('privacy.title') }}</h1>
    <p
      v-for="(p, index) in $tm('privacy.description')"
      :key="index"
    >
      {{ index }}
      {{ $rt(p) }}
    </p>
  </div>
</template>

<i18n lang="yaml" global>
en-GB:
  privacy:
    title: Privacy Policy
    description:
      - We collect no data
      - We collect no data
      - We collect no data

es-ES:
  privacy:
    title: Privacy Policy
    description:
      - We collect no data
      - We collect no data
      - We collect no data
</i18n>
