<script setup lang="ts">
const props = defineProps<{
  isOffline: boolean
  /* Opens the native disclosure on mount; the user may close it afterwards. */
  open?: boolean
}>()

const emit = defineEmits<{
  (event: 'rotate-key'): void
  (event: 'delete-space'): void
}>()

const { t } = useI18n()
const { openConfirmation } = useConfirmation()

const disabledReason = computed(() =>
  props.isOffline ? t('sharing.requires_connection') : undefined
)

async function confirmRotateKey() {
  if (props.isOffline) return
  const confirmed = await openConfirmation({
    title: t('sharing.danger.rotate_key'),
    description: t('sharing.danger.rotate_key_body'),
    confirmMessage: t('sharing.danger.rotate_key')
  })
  if (confirmed) emit('rotate-key')
}
</script>

<template>
  <details class="p-4 rounded-3xl bg-elevated/40" :open="props.open || undefined">
    <summary class="text-base font-bold text-error cursor-pointer">
      {{ t('sharing.advanced') }}
    </summary>

    <div class="space-y-4 pt-4">
      <div class="space-y-2">
        <h4 class="text-base font-bold text-error">
          {{ t('sharing.danger.rotate_key') }}
        </h4>
        <p class="text-sm text-muted">{{ t('sharing.danger.rotate_key_body') }}</p>
        <UButton
          size="lg"
          variant="outline"
          color="error"
          icon="i-mingcute-lock-line"
          :label="t('sharing.danger.rotate_key')"
          :title="disabledReason"
          :disabled="isOffline"
          @click="confirmRotateKey"
        />
      </div>

      <div class="space-y-2">
        <h4 class="text-base font-bold text-error">
          {{ t('sharing.danger.delete_space') }}
        </h4>
        <UButton
          size="lg"
          variant="ghost"
          color="error"
          icon="i-mingcute-delete-line"
          :label="t('sharing.danger.delete_space')"
          :title="disabledReason"
          :disabled="isOffline"
          @click="emit('delete-space')"
        />
      </div>
    </div>
  </details>
</template>
