<script setup lang="ts">
import type { Priority } from '../../../types/content'
import type { DocumentSummary } from '../../../types/v6'
import { fromDateInputValue, toDateInputValue } from '../../utils/document-views'

const open = defineModel<boolean>({ required: true })

const props = defineProps<{
  document: DocumentSummary | null
}>()

const emit = defineEmits<{
  (
    event: 'save',
    payload: { due: number | null; priority: Priority }
  ): void
}>()

const { t } = useI18n()

const dueValue = ref('')
const priority = ref<Priority>(null)

/** `null` is the default priority: the medium step. */
const priorityOptions: { value: Exclude<Priority, null>; labelKey: string }[] = [
  { value: 'low', labelKey: 'priority.low' },
  { value: 'medium', labelKey: 'priority.medium' },
  { value: 'high', labelKey: 'priority.high' }
]

const effectivePriority = computed(() => priority.value ?? 'medium')

watch(
  [open, () => props.document],
  ([isOpen]) => {
    if (!isOpen) return
    dueValue.value = toDateInputValue(props.document?.due ?? null)
    priority.value = props.document?.priority ?? null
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

      <fieldset class="space-y-2">
        <legend class="text-sm font-bold">{{ t('tasks.priority') }}</legend>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="option in priorityOptions"
            :key="String(option.value)"
            type="button"
            :label="t(option.labelKey)"
            :variant="effectivePriority === option.value ? 'solid' : 'outline'"
            :color="effectivePriority === option.value ? 'primary' : 'neutral'"
            :aria-pressed="effectivePriority === option.value"
            size="lg"
            @click="priority = option.value"
          />
        </div>
      </fieldset>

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
