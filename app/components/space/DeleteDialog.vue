<script lang="ts" setup>
const props = defineProps<{
  spaceName: string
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
    :title="t('spaces.delete_confirm', { space: props.spaceName })"
    :label="t('sharing.danger.delete_space_hint')"
    :required-name="props.spaceName"
    :confirm-label="t('delete')"
    confirm-on-enter
    @confirm="emit('confirm')"
  />
</template>
