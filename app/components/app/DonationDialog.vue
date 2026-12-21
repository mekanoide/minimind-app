<script lang="ts" setup>
const { t } = useI18n()
const { getPreference, setPreference } = useDatabase()

const COUNTER_KEY = 'appOpenCount'
const REMINDER_INTERVAL = 15

const isOpen = ref(false)

/**
 * Increments the app open counter and shows the donation reminder
 * every REMINDER_INTERVAL opens.
 */
async function checkAndIncrement(): Promise<void> {
  const raw = await getPreference(COUNTER_KEY)
  const count = (raw ? parseInt(raw, 10) : 0) + 1
  await setPreference(COUNTER_KEY, String(count))

  if (count % REMINDER_INTERVAL === 0) {
    isOpen.value = true
  }
}

/**
 * Closes the donation reminder modal.
 */
function close(): void {
  isOpen.value = false
}

onMounted(() => {
  checkAndIncrement()
})
</script>

<template>
  <UiDialog v-model="isOpen" :title="t('support.title')">
    <div class="space-y-4">
      <p class="text-toned">{{ t('support.reminder') }}</p>
      <footer class="flex gap-4">
        <UButton
          :label="t('support.donate')"
          to="/sponsor"
          color="primary"
          variant="solid"
          class="flex-1"
          size="xl"
          icon="i-iconoven-heart"
          @click="close"
        />
      </footer>
    </div>
  </UiDialog>
</template>
