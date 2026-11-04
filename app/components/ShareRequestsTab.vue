<script setup lang="ts">
import type { SharingRequestView } from '../../types/sharing'

defineProps<{
  pending: SharingRequestView[]
  approved: SharingRequestView[]
  offline: boolean
}>()

const emit = defineEmits<{
  (event: 'approve', requestId: string): void
  (event: 'reject', requestId: string): void
}>()

const { t } = useI18n()
const toast = useToast()

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(value)
  )
}

async function copyFingerprint(fingerprint: string) {
  try {
    await navigator.clipboard.writeText(fingerprint)
    toast.add({ title: t('sharing.copied'), icon: 'i-mingcute-check-line' })
  } catch {
    toast.add({ title: t('sharing.error'), icon: 'i-mingcute-alert-line' })
  }
}
</script>

<template>
  <section class="space-y-5">
    <p
      v-if="pending.length === 0 && approved.length === 0"
      class="text-sm text-muted"
    >
      {{ t('sharing.requests.empty') }}
    </p>

    <div v-if="pending.length > 0" class="space-y-2">
      <h3 class="text-base font-bold">{{ t('sharing.requests.pending') }}</h3>
      <ul class="space-y-2">
        <li
          v-for="request in pending"
          :key="request.id"
          class="space-y-3 p-4 rounded-3xl bg-elevated/60"
        >
          <div class="flex flex-wrap items-center gap-2">
            <UIcon
              name="i-mingcute-user-add-line"
              class="text-primary shrink-0"
              aria-hidden="true"
            />
            <div class="flex-1 min-w-0">
              <p class="text-base font-bold truncate">{{ request.alias }}</p>
              <p class="text-sm text-muted">
                {{ t('sharing.requests.requested', { date: formatDate(request.requestedAt) }) }}
              </p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <code class="text-sm text-muted break-all">{{
              t('sharing.requests.fingerprint', {
                fingerprint: request.fingerprint
              })
            }}</code>
            <UButton
              variant="ghost"
              color="neutral"
              size="lg"
              icon="i-mingcute-copy-2-line"
              :aria-label="t('sharing.copied')"
              @click="copyFingerprint(request.fingerprint)"
            />
          </div>
          <div class="flex flex-wrap gap-2">
            <UButton
              size="lg"
              icon="i-mingcute-check-line"
              :label="t('sharing.requests.approve')"
              :title="offline ? t('sharing.requires_connection') : undefined"
              :disabled="offline"
              @click="emit('approve', request.id)"
            />
            <UButton
              size="lg"
              variant="outline"
              color="neutral"
              icon="i-mingcute-close-line"
              :label="t('sharing.requests.reject')"
              :title="offline ? t('sharing.requires_connection') : undefined"
              :disabled="offline"
              @click="emit('reject', request.id)"
            />
          </div>
        </li>
      </ul>
    </div>

    <div v-if="approved.length > 0" class="space-y-2">
      <h3 class="text-base font-bold">{{ t('sharing.requests.approved_waiting') }}</h3>
      <ul class="space-y-2">
        <li
          v-for="request in approved"
          :key="request.id"
          class="flex items-center gap-2 p-4 rounded-3xl bg-elevated/40"
        >
          <UIcon
            name="i-mingcute-time-line"
            class="text-muted shrink-0"
            aria-hidden="true"
          />
          <span class="text-base font-bold truncate">{{ request.alias }}</span>
        </li>
      </ul>
    </div>
  </section>
</template>
