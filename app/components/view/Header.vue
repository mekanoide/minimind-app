<script setup lang="ts">
import { viewForPath } from '../../utils/views'

const route = useRoute()
const { t } = useI18n()
const searchStore = useSearchStore()
const labelsStore = useLabelsStore()

/** The title names the active View; the selector only switches between them. */
const title = computed(() => {
  const view = viewForPath(route.path)
  return view ? t(view.labelKey) : ''
})

/** The toolbar and the sidebar write the same filter, so both stay in sync. */
const labelFilter = computed<string[]>({
  get: () => labelsStore.selectedLabelIds,
  set: (ids) => labelsStore.setLabelFilter(ids)
})
</script>

<template>
  <div
    class="relative flex items-center justify-between gap-4 md:px-8 bg-default/80 backdrop-blur-xl"
  >
    <div class="flex gap-2 items-center">
      <h1 class="font-bold text-xl" tabindex="-1" data-page-title>{{ title }}</h1>
      <slot name="toolbar" />
    </div>
    <div class="flex py-4">
      <UiPopover :label="$t('filter_by_labels')">
        <UButton
          variant="ghost"
          icon="i-iconoven-tag"
          size="xl"
          color="neutral"
          :aria-label="$t('filter_by_labels')"
          :title="$t('filter_by_labels')"
        />
        <template #content>
          <LabelSelector v-model="labelFilter" />
        </template>
      </UiPopover>
      <UButton
        variant="ghost"
        icon="i-iconoven-search"
        size="xl"
        color="neutral"
        :aria-label="$t('search')"
        :title="$t('search')"
        @click="searchStore.open()"
      />
    </div>
    <!-- Contextual actions (e.g. selection) replace the title row instead of
         stacking under it, so their controls never duplicate the header ones. -->
    <slot name="overlay" />
    <Transition name="slide-up">
      <AppSearchOverlay v-if="searchStore.isOpen" class="mx-8" />
    </Transition>
  </div>
  <!-- The per-View capture field sits under the title row, inside the sticky
       subheader, so it stays reachable while the list scrolls. -->
  <div v-if="$slots.default" class="mb-4 md:px-8">
    <slot />
  </div>
</template>
