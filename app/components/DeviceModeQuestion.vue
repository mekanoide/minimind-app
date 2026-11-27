<script setup lang="ts">
/**
 * The device question, asked during sign-out.
 *
 * It used to block the start of a session, long before anything depended on the
 * answer. Here the consequence is the next thing that happens: a shared device
 * deletes this account's copy from the browser, a private one keeps it and
 * reopens it without a session so the content stays usable offline.
 */
const { modeQuestionOpen, answerDeviceMode, cancelDeviceMode } = useLogout()

const { t } = useI18n()
</script>

<template>
  <ResponsiveDialog
    v-model="modeQuestionOpen"
    :title="t('device_mode.title')"
    @close="cancelDeviceMode"
  >
    <div class="space-y-6">
      <p class="text-sm text-muted">{{ t('device_mode.body') }}</p>
      <div class="flex flex-col gap-2">
        <UButton
          block
          size="xl"
          :label="t('device_mode.personal')"
          @click="answerDeviceMode('personal')"
        />
        <UButton
          block
          size="xl"
          variant="outline"
          color="neutral"
          :label="t('device_mode.shared')"
          @click="answerDeviceMode('shared')"
        />
      </div>
      <p class="text-xs text-muted">{{ t('device_mode.hint') }}</p>
    </div>
  </ResponsiveDialog>
</template>
