<script setup lang="ts">
const {
  open,
  pending,
  error,
  syncing,
  syncAndSignOut,
  exportPendingData,
  discardAndSignOut,
  cancel
} = useLogout()

const { t } = useI18n()
</script>

<template>
  <ResponsiveDialog
    v-model="open"
    :title="t('logout_guard.title')"
    :dismissible="!syncing"
  >
    <div class="space-y-4">
      <p class="text-sm text-muted">
        {{ t('logout_guard.body', { count: pending }) }}
      </p>
      <p v-if="error" class="text-sm text-error">
        {{ t(`logout_guard.errors.${error}`) }}
      </p>
      <UButton
        block
        size="xl"
        :loading="syncing"
        :label="t('logout_guard.sync')"
        @click="syncAndSignOut"
      />
      <UButton
        block
        size="xl"
        variant="outline"
        color="neutral"
        :disabled="syncing"
        :label="t('logout_guard.export')"
        @click="exportPendingData"
      />
      <UButton
        block
        size="xl"
        variant="ghost"
        color="error"
        :disabled="syncing"
        :label="t('logout_guard.discard')"
        @click="discardAndSignOut"
      />
      <UButton
        block
        size="xl"
        variant="ghost"
        color="neutral"
        :disabled="syncing"
        :label="t('logout_guard.cancel')"
        @click="cancel"
      />
    </div>
  </ResponsiveDialog>
</template>
