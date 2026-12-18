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
</script>

<template>
  <UiTypedNameDialog
    v-model="open"
    :title="t('sharing.danger.delete_space_confirm', { space: props.spaceName })"
    :label="t('sharing.danger.delete_space_hint')"
    :required-name="props.spaceName"
    :confirm-label="t('sharing.danger.delete_space')"
    :disabled="props.offline"
    @confirm="emit('confirm')"
  >
    <p class="text-sm text-error">
      {{ t('sharing.danger.delete_space_body', { count: props.memberCount }) }}
    </p>
  </UiTypedNameDialog>
</template>
