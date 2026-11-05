<script setup lang="ts">
const user = useSupabaseUser()
const { hasAnswered, setMode } = useDeviceMode()

const { t } = useI18n()

const open = computed(() => Boolean(user.value) && !hasAnswered.value)

function choose(mode: 'personal' | 'shared') {
  setMode(mode)
}
</script>

<template>
  <ResponsiveDialog
    :model-value="open"
    :title="t('device_mode.title')"
    :dismissible="false"
  >
    <div class="space-y-6">
      <p class="text-sm text-muted">{{ t('device_mode.body') }}</p>
      <div class="flex flex-col gap-2">
        <UButton
          block
          size="xl"
          :label="t('device_mode.personal')"
          @click="choose('personal')"
        />
        <UButton
          block
          size="xl"
          variant="outline"
          color="neutral"
          :label="t('device_mode.shared')"
          @click="choose('shared')"
        />
      </div>
      <p class="text-xs text-muted">{{ t('device_mode.hint') }}</p>
    </div>
  </ResponsiveDialog>
</template>
