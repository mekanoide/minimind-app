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
          <!-- The View selector already names the active View; the heading
               stays for screen readers so the document keeps its outline. -->
          <h1 class="sr-only">{{ props.title }}</h1>
          <slot name="title-actions" />
          <slot name="left" />
        </div>
        <div class="flex items-center justify-end gap-2">
          <UButton
            variant="ghost"
            icon="i-tabler-search"
            size="xl"
            color="neutral"
            :aria-label="$t('search')"
            @click="storeSearch.open()"
          />
          <slot name="right" />
        </div>
      </header>
      <AppSearchOverlay v-else />
    </Transition>
  </div>
</template>
