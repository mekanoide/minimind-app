<script setup lang="ts">
import { viewForPath } from '../../constants/views'

const route = useRoute()
const { t } = useI18n()
const { isDesktop } = useDeviceType()
const searchStore = useSearchStore()

/** The title names the active View; the selector only switches between them. */
const title = computed(() => {
  const view = viewForPath(route.path)
  return view ? t(view.labelKey) : ''
})
</script>

<template>
  <header class="relative flex items-center justify-start gap-4 p-4 md:px-8">
    <h1 class="font-bold text-xl">{{ title }}</h1>
    <div class="flex gap-2 items-center">
      <slot name="toolbar" />
      <UTooltip>
        <UTooltip>
          <UButton
            variant="ghost"
            icon="i-iconoven-tag"
            size="xl"
            color="neutral"
            :aria-label="$t('labels.title')"
            @click="searchStore.open()"
          />
        </UTooltip>
        <UButton
          variant="ghost"
          icon="i-iconoven-search"
          size="xl"
          color="neutral"
          :aria-label="$t('search')"
          @click="searchStore.open()"
        />
      </UTooltip>
    </div>
    <Transition name="slide-up">
      <AppSearchOverlay v-if="searchStore.isOpen" />
    </Transition>
  </header>
</template>
