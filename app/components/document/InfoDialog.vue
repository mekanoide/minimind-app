<script setup lang="ts">
import type { Document } from '../../../types/v6'
import { countMarkdownText } from '../../utils/markdown-stats'
import type { MarkdownTextStats } from '../../utils/markdown-stats'

const open = defineModel<boolean>({ required: true })

const props = defineProps<{
  document: Document
}>()

const { t, locale } = useI18n()

const stats = ref<MarkdownTextStats>({ characters: 0, words: 0 })

// Count only while the dialog is open: parsing the whole body on every edit
// would be wasted work while it stays closed.
watch(
  [open, () => props.document.body],
  ([isOpen, body]) => {
    if (isOpen) stats.value = countMarkdownText(body)
  },
  { immediate: true }
)

function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(timestamp)
}

function toIso(timestamp: number): string {
  return new Date(timestamp).toISOString()
}

function formatCount(value: number): string {
  return new Intl.NumberFormat(locale.value).format(value)
}
</script>

<template>
  <UiDialog v-model="open" :title="t('document_info.title')">
    <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
      <dt class="text-muted">{{ t('document_info.characters') }}</dt>
      <dd>{{ formatCount(stats.characters) }}</dd>

      <dt class="text-muted">{{ t('document_info.words') }}</dt>
      <dd>{{ formatCount(stats.words) }}</dd>
      <USeparator class="col-span-2 my-4" />
      <dt class="text-muted">{{ t('document_info.created_at') }}</dt>
      <dd>
        <time :datetime="toIso(document.createdAt)">
          {{ formatDateTime(document.createdAt) }}
        </time>
      </dd>

      <dt class="text-muted">{{ t('document_info.updated_at') }}</dt>
      <dd>
        <time :datetime="toIso(document.updatedAt)">
          {{ formatDateTime(document.updatedAt) }}
        </time>
      </dd>
    </dl>
  </UiDialog>
</template>
