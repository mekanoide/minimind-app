<script setup lang="ts">
import type { DocumentLayout } from '../../../types/views'

const model = defineModel<DocumentLayout>({ required: true })

const { t } = useI18n()

const options: { labelKey: string; value: DocumentLayout; icon: string }[] = [
  { labelKey: 'views.grid', value: 'grid', icon: 'i-iconoven-grid' },
  { labelKey: 'views.list', value: 'list', icon: 'i-iconoven-list-bullet' }
]
</script>

<template>
  <div
    role="group"
    :aria-label="t('views.layout')"
    class="flex items-center gap-1 rounded-xl bg-elevated p-1 ring ring-default"
  >
    <UButton
      v-for="option in options"
      :key="option.value"
      :icon="option.icon"
      :aria-label="t(option.labelKey)"
      :aria-pressed="model === option.value"
      :variant="model === option.value ? 'solid' : 'ghost'"
      :color="model === option.value ? 'primary' : 'neutral'"
      size="lg"
      @click="model = option.value"
    />
  </div>
</template>
