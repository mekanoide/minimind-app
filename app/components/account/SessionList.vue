<script setup lang="ts">
const { t } = useI18n()
const toast = useToast()
const { openConfirmation } = useConfirmation()
const { getSessions, revokeSession } = useSessionManager()

const sessions = ref<Awaited<ReturnType<typeof getSessions>>>([])
const isLoading = ref(true)

onMounted(async () => {
  await loadSessions()
})

/**
 * Loads sessions from the server.
 */
async function loadSessions() {
  isLoading.value = true
  try {
    sessions.value = await getSessions()
  } catch {
    // Silently fail — empty list is shown
  } finally {
    isLoading.value = false
  }
}

/**
 * Formats a date string as relative time.
 */
function formatLastActive(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMins < 1) return t('today')
  if (diffMins < 60) return `${diffMins}m`
  if (diffHours < 24) return `${diffHours}h`
  return `${diffDays}d`
}

/**
 * Handles session revocation with confirmation.
 */
async function handleRevoke(sessionId: string) {
  const confirmed = await openConfirmation({
    title: t('settings.revoke_session_confirmation'),
    description: t('settings.revoke_session_description'),
    confirmMessage: t('settings.revoke_session'),
    cancelMessage: t('cancel')
  })

  if (!confirmed) return

  try {
    await revokeSession(sessionId)
    toast.add({
      title: t('settings.revoke_session_success'),
      icon: 'i-iconoven-check'
    })
    await loadSessions()
  } catch {
    toast.add({
      title: t('auth.errors.unknown_error'),
      color: 'error',
      icon: 'i-iconoven-alert-circle'
    })
  }
}
</script>

<template>
  <div class="space-y-3">
    <div v-if="isLoading" class="flex justify-center py-4" role="status">
      <UIcon name="i-iconoven-spinner" class="animate-spin text-xl" aria-hidden="true" />
      <span class="sr-only">{{ $t('settings.loading_sessions') }}</span>
    </div>
    <template v-else>
      <div
        v-for="session in sessions"
        :key="session.id"
        class="flex items-center justify-between p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900"
      >
        <div>
          <div class="font-medium flex items-center gap-2">
            {{ session.device_name }}
            <UBadge v-if="session.is_current" size="sm" color="primary">
              {{ $t('settings.current_session') }}
            </UBadge>
          </div>
          <div class="text-sm text-muted">
            {{ $t('settings.last_active') }}: {{ formatLastActive(session.last_active) }}
          </div>
        </div>
        <UButton
          v-if="!session.is_current"
          size="sm"
          color="error"
          variant="ghost"
          :label="$t('settings.revoke_session')"
          :aria-label="
            $t('settings.revoke_session_device', { device: session.device_name })
          "
          @click="handleRevoke(session.id)"
        />
      </div>
      <p v-if="sessions.length === 0" class="text-muted text-center py-4">
        {{ $t('settings.no_sessions') }}
      </p>
    </template>
  </div>
</template>
