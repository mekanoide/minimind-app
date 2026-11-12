<script lang="ts" setup>
const props = defineProps<{
  spaceName: string
}>()

const emit = defineEmits<{
  (event: 'confirm'): void
}>()

const open = defineModel<boolean>()

const { t } = useI18n()

const typedName = ref('')
const canDelete = computed(() => typedName.value.trim() === props.spaceName)

watch(open, (value) => {
  if (value) typedName.value = ''
})

function handleConfirm() {
  if (!canDelete.value) return
  emit('confirm')
  open.value = false
}
</script>

<template>
  <ResponsiveDialog
    v-model="open"
    :title="t('spaces.delete_confirm', { space: spaceName })"
  >
    <section class="space-y-4">
      <UFormField name="space-name" :label="t('sharing.danger.delete_space_hint')">
        <UInput
          v-model="typedName"
          size="xl"
          class="w-full"
          autocomplete="off"
          @keydown.enter.stop="handleConfirm"
        />
      </UFormField>
      <footer class="flex flex-wrap gap-2">
        <UButton
          variant="outline"
          color="neutral"
          size="xl"
          icon="i-mingcute-close-line"
          :label="t('cancel')"
          @click="open = false"
        />
        <UButton
          color="error"
          size="xl"
          icon="i-mingcute-delete-line"
          :label="t('delete')"
          :disabled="!canDelete"
          @click="handleConfirm"
        />
      </footer>
    </section>
  </ResponsiveDialog>
</template>
