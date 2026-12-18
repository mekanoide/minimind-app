<script setup lang="ts">
import type { DocumentSummary } from '../../../types/v6'
import { HIGH_PRIORITY_ICON } from '../../constants/priorities'
import { fromDateInputValue, toDateInputValue } from '../../utils/document-views'

const open = defineModel<boolean>({ required: true })

const props = defineProps<{
  document: DocumentSummary | null
}>()

const emit = defineEmits<{
  (
    event: 'save',
    payload: { due: number | null; priority: boolean }
  ): void
}>()

const { t } = useI18n()

const dueValue = ref('')
const priority = ref(false)

watch(
  [open, () => props.document],
  ([isOpen]) => {
    if (!isOpen) return
    dueValue.value = toDateInputValue(props.document?.due ?? null)
    priority.value = props.document?.priority ?? false
  },
  { immediate: true }
)

function save(): void {
  emit('save', {
    due: fromDateInputValue(dueValue.value),
    priority: priority.value
  })
  open.value = false
}
</script>

<template>
  <UiDialog v-model="open" :title="t('views.details')">
    <form class="space-y-4" @submit.prevent="save">
      <label class="block space-y-1">
        <span class="text-sm font-bold">{{ t('views.due_date') }}</span>
        <UInput
          v-model="dueValue"
          type="date"
          size="xl"
          class="w-full"
          :aria-label="t('views.due_date')"
        />
      </label>

      <div class="space-y-2">
        <span class="text-sm font-bold">{{ t('tasks.priority') }}</span>
        <UButton
          type="button"
          :label="t('priority.high_priority')"
          :icon="HIGH_PRIORITY_ICON"
          :variant="priority ? 'solid' : 'outline'"
          :color="priority ? 'primary' : 'neutral'"
          :aria-pressed="priority"
          size="lg"
          @click="priority = !priority"
        />
      </div>

      <footer class="flex justify-end gap-2">
        <UButton
          type="button"
          variant="outline"
          color="neutral"
          :label="t('cancel')"
          @click="open = false"
        />
        <UButton type="submit" :label="t('save')" />
      </footer>
    </form>
  </UiDialog>
</template>
