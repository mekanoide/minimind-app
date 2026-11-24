<script setup lang="ts">
import type { ProjectedDocument } from '../services/document-projection'

const props = defineProps<{
  document: ProjectedDocument | null
}>()

const open = defineModel<boolean>({ required: true })
const { t } = useI18n()

const title = computed(() => props.document?.title || t('untitled'))
</script>

<template>
  <ResponsiveDialog v-model="open" :title="title">
    <article v-if="document" class="space-y-4">
      <MarkdownContent :content="document.body" />
      <div class="flex justify-end">
        <UButton
          variant="outline"
          color="neutral"
          size="lg"
          :label="$t('close')"
          @click="open = false"
        />
      </div>
    </article>
  </ResponsiveDialog>
</template>
