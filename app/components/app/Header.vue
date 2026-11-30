<script setup lang="ts">
const props = defineProps<{
  title: string
}>()
const storeSearch = useSearchStore()
</script>

<template>
  <div class="relative h-16 my-2">
    <Transition name="slide-up">
      <header v-if="!storeSearch.isOpen" class="flex items-center justify-between relative h-full">
        <div class="flex gap-1 items-center">
          <h1 class="text-2xl font-bold mr-4">{{ props.title }}</h1>
          <slot name="title-actions" />
          <UButton
            variant="ghost"
            icon="i-tabler-search"
            size="xl"
            color="neutral"
            :aria-label="$t('search')"
            @click="storeSearch.open()"
          />
          <slot name="left" />
        </div>
        <div class="flex items-center justify-end gap-2">
          <slot name="right" />
        </div>
      </header>
      <AppSearchOverlay v-else />
    </Transition>
  </div>
</template>
