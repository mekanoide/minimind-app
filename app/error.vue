<script setup lang="ts">
import type { ButtonProps } from '@nuxt/ui'

const { t } = useI18n()

const error = useError()

const clear = {
  label: t('back_home'),
  color: 'neutral',
  size: 'xl',
  icon: 'i-tabler-arrow-left'
}
</script>

<template>
  <UError
    :error="error"
    :clear="clear as ButtonProps"
  />
</template>
