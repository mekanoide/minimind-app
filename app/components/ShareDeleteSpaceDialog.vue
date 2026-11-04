<script setup lang="ts">
const props = defineProps<{
  spaceName: string
  memberCount: number
  offline: boolean
}>()

const emit = defineEmits<{
  (event: 'confirm'): void
}>()

const open = defineModel<boolean>()

const { t } = useI18n()

const typedName = ref('')
const canDelete = computed(
  () => typedName.value.trim() === props.spaceName && !props.offline
)

watch(open, (value) => {
  if (value) typedName.value = ''
})

function confirmDelete() {
  if (!canDelete.value) return
  emit('confirm')
  open.value = false
}
</script>

<template>
  <ResponsiveDialog
    v-model="open"
    :title="t('sharing.danger.delete_space_confirm', { space: spaceName })"
  >
    <section class="space-y-4">
      <p class="text-sm text-error">
        {{ t('sharing.danger.delete_space_body', { count: memberCount }) }}
      </p>
      <UFormField name="space-name" :label="t('sharing.danger.delete_space_hint')">
        <UInput
          v-model="typedName"
          size="xl"
          class="w-full"
          autocomplete="off"
          :disabled="offline"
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
          :label="t('sharing.danger.delete_space')"
          :disabled="!canDelete"
          @click="confirmDelete"
        />
      </footer>
    </section>
  </ResponsiveDialog>
</template>
