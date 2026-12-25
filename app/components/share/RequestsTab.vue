<script setup lang="ts">
import type { SharingRequestView } from '../../../types/sharing'
import { useClipboardCopy } from '../../composables/useClipboardCopy'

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
const { copy } = useClipboardCopy()

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

async function copyFingerprint(fingerprint: string) {
  await copy(fingerprint, {
    successTitle: t('sharing.copied'),
    errorTitle: t('sharing.error')
  })
}
</script>

<template>
  <section class="space-y-5">
    <p v-if="pending.length === 0 && approved.length === 0" class="text-sm text-muted">
      {{ t('sharing.requests.empty') }}
    </p>

    <div v-if="pending.length > 0" class="space-y-2">
      <h4 class="text-base font-bold">{{ t('sharing.requests.pending') }}</h4>
      <ul class="space-y-2">
        <li
          v-for="request in pending"
          :key="request.id"
          class="space-y-3 p-4 rounded-xl bg-elevated/80"
        >
          <div class="flex flex-wrap items-center gap-2">
            <UIcon name="i-iconoven-user-plus" class="text-primary shrink-0" aria-hidden="true" />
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
              icon="i-iconoven-copy"
              :aria-label="
                t('sharing.requests.copy_fingerprint_named', { alias: request.alias })
              "
              @click="copyFingerprint(request.fingerprint)"
            />
          </div>
          <div class="flex flex-wrap gap-2">
            <UButton
              size="lg"
              icon="i-iconoven-check"
              :label="t('sharing.requests.approve')"
              :aria-label="t('sharing.requests.approve_named', { alias: request.alias })"
              :title="offline ? t('sharing.requires_connection') : undefined"
              :disabled="offline"
              @click="emit('approve', request.id)"
            />
            <UButton
              size="lg"
              variant="outline"
              color="neutral"
              icon="i-iconoven-close"
              :label="t('sharing.requests.reject')"
              :aria-label="t('sharing.requests.reject_named', { alias: request.alias })"
              :title="offline ? t('sharing.requires_connection') : undefined"
              :disabled="offline"
              @click="emit('reject', request.id)"
            />
          </div>
        </li>
      </ul>
    </div>

    <div v-if="approved.length > 0" class="space-y-2">
      <h4 class="text-base font-bold">{{ t('sharing.requests.approved_waiting') }}</h4>
      <ul class="space-y-2">
        <li
          v-for="request in approved"
          :key="request.id"
          class="flex flex-wrap items-center gap-2 p-4 rounded-xl bg-elevated/40"
        >
          <UIcon name="i-iconoven-clock" class="text-muted shrink-0" aria-hidden="true" />
          <span class="flex-1 min-w-0 text-base font-bold truncate">{{ request.alias }}</span>
          <UButton
            variant="ghost"
            color="error"
            size="lg"
            icon="i-iconoven-close"
            :label="t('sharing.requests.revoke')"
            :aria-label="t('sharing.requests.revoke_named', { alias: request.alias })"
            :title="offline ? t('sharing.requires_connection') : undefined"
            :disabled="offline"
            @click="emit('reject', request.id)"
          />
        </li>
      </ul>
    </div>
  </section>
</template>
