<script setup lang="ts">
import type { SharingLinkView } from '../../types/sharing'

const props = defineProps<{
  activeLink: SharingLinkView | null
  pastLinks: SharingLinkView[]
  isOffline: boolean
}>()

const emit = defineEmits<{
  (event: 'create'): void
  (event: 'rotate'): void
  (event: 'revoke'): void
  (event: 'rotate-key'): void
  (event: 'delete-space'): void
}>()

const { t } = useI18n()
const toast = useToast()
const { openConfirmation } = useConfirmation()

const disabledReason = computed(() =>
  props.isOffline ? t('sharing.requires_connection') : undefined
)

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(value)
  )
}

function statusLabel(link: SharingLinkView): string {
  return link.status === 'expired'
    ? t('sharing.links.expired')
    : t('sharing.links.revoked')
}

async function copyLink() {
  if (!props.activeLink) return
  try {
    await navigator.clipboard.writeText(props.activeLink.url)
    toast.add({ title: t('sharing.links.copied'), icon: 'i-mingcute-check-line' })
  } catch {
    toast.add({ title: t('sharing.error'), icon: 'i-mingcute-alert-line' })
  }
}

async function confirmRotate() {
  if (props.isOffline) return
  const confirmed = await openConfirmation({
    title: t('sharing.links.rotate'),
    description: t('sharing.links.rotate_confirm'),
    confirmMessage: t('sharing.links.rotate')
  })
  if (confirmed) emit('rotate')
}

async function confirmRevoke() {
  if (props.isOffline) return
  const confirmed = await openConfirmation({
    title: t('sharing.links.revoke'),
    description: t('sharing.links.revoke_confirm'),
    confirmMessage: t('sharing.links.revoke')
  })
  if (confirmed) emit('revoke')
}

async function confirmRotateKey() {
  if (props.isOffline) return
  const confirmed = await openConfirmation({
    title: t('sharing.danger.rotate_key'),
    description: t('sharing.danger.rotate_key_body'),
    confirmMessage: t('sharing.danger.rotate_key')
  })
  if (confirmed) emit('rotate-key')
}
</script>

<template>
  <section class="space-y-5">
    <p v-if="isOffline" class="text-sm text-error">
      {{ t('sharing.offline') }}
    </p>

    <div
      v-if="activeLink"
      class="space-y-2 p-3 rounded-3xl bg-elevated/60"
    >
      <h3 class="text-sm font-bold">{{ t('sharing.links.active') }}</h3>
      <p class="text-xs text-muted">
        {{ t('sharing.links.expires', { date: formatDate(activeLink.expiresAt) }) }}
        ·
        {{ t('sharing.links.uses', { used: activeLink.uses, max: activeLink.maxUses }) }}
      </p>
      <code class="text-xs break-all">{{ activeLink.url }}</code>
      <div class="flex flex-wrap gap-2">
        <UButton
          size="sm"
          variant="outline"
          color="neutral"
          icon="i-mingcute-copy-2-line"
          :label="t('sharing.links.copy')"
          @click="copyLink"
        />
        <UButton
          size="sm"
          variant="outline"
          color="neutral"
          icon="i-mingcute-refresh-4-line"
          :label="t('sharing.links.rotate')"
          :title="disabledReason"
          :disabled="isOffline"
          @click="confirmRotate"
        />
        <UButton
          size="sm"
          variant="ghost"
          color="error"
          icon="i-mingcute-close-line"
          :label="t('sharing.links.revoke')"
          :title="disabledReason"
          :disabled="isOffline"
          @click="confirmRevoke"
        />
      </div>
      <p class="text-xs text-muted">{{ t('sharing.links.sensitive') }}</p>
    </div>

    <div v-else class="space-y-2">
      <p class="text-sm text-muted">{{ t('sharing.links.empty') }}</p>
      <UButton
        size="lg"
        icon="i-mingcute-add-line"
        :label="t('sharing.links.create')"
        :title="disabledReason"
        :disabled="isOffline"
        @click="emit('create')"
      />
      <p class="text-xs text-muted">{{ t('sharing.links.defaults') }}</p>
    </div>

    <details v-if="pastLinks.length > 0">
      <summary class="text-sm font-bold cursor-pointer">
        {{ t('sharing.links.past') }}
      </summary>
      <ul class="mt-2 space-y-1">
        <li
          v-for="link in pastLinks"
          :key="link.id"
          class="flex flex-wrap gap-2 text-xs text-muted"
        >
          <span>{{ statusLabel(link) }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ formatDate(link.expiresAt) }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ t('sharing.links.uses', { used: link.uses, max: link.maxUses }) }}</span>
        </li>
      </ul>
    </details>

    <USeparator />

    <div class="space-y-2">
      <h3 class="text-sm font-bold text-error">{{ t('sharing.danger.rotate_key') }}</h3>
      <p class="text-xs text-muted">{{ t('sharing.danger.rotate_key_body') }}</p>
      <UButton
        size="sm"
        variant="outline"
        color="error"
        icon="i-mingcute-lock-line"
        :label="t('sharing.danger.rotate_key')"
        :title="disabledReason"
        :disabled="isOffline"
        @click="confirmRotateKey"
      />
    </div>

    <div class="space-y-2">
      <h3 class="text-sm font-bold text-error">{{ t('sharing.danger.delete_space') }}</h3>
      <UButton
        size="sm"
        variant="ghost"
        color="error"
        icon="i-mingcute-delete-line"
        :label="t('sharing.danger.delete_space')"
        :title="disabledReason"
        :disabled="isOffline"
        @click="emit('delete-space')"
      />
    </div>
  </section>
</template>
