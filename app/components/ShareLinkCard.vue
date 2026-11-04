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
}>()

const { t } = useI18n()
const toast = useToast()
const { openConfirmation } = useConfirmation()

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
</script>

<template>
  <section class="space-y-4 p-4 rounded-3xl bg-elevated/60">
    <h3 class="text-base font-bold">{{ t('sharing.links.title') }}</h3>

    <p v-if="isOffline" class="text-sm text-error">
      {{ t('sharing.offline') }}
    </p>

    <div v-if="activeLink" class="space-y-3">
      <p class="text-sm text-muted">
        {{ t('sharing.links.expires', { date: formatDate(activeLink.expiresAt) }) }}
        ·
        {{ t('sharing.links.uses', { used: activeLink.uses, max: activeLink.maxUses }) }}
      </p>
      <code class="block text-sm break-all">{{ activeLink.url }}</code>
      <div class="flex flex-wrap gap-2">
        <UButton
          size="lg"
          variant="outline"
          color="neutral"
          icon="i-mingcute-copy-2-line"
          :label="t('sharing.links.copy')"
          @click="copyLink"
        />
        <UButton
          size="lg"
          variant="outline"
          color="neutral"
          icon="i-mingcute-refresh-4-line"
          :label="t('sharing.links.rotate')"
          :disabled="isOffline"
          @click="confirmRotate"
        />
        <UButton
          size="lg"
          variant="ghost"
          color="error"
          icon="i-mingcute-close-line"
          :label="t('sharing.links.revoke')"
          :disabled="isOffline"
          @click="confirmRevoke"
        />
      </div>
      <p class="text-sm text-muted">{{ t('sharing.links.sensitive') }}</p>
    </div>

    <div v-else class="space-y-3">
      <p class="text-sm text-muted">{{ t('sharing.links.empty') }}</p>
      <UButton
        block
        size="xl"
        icon="i-mingcute-add-line"
        :label="t('sharing.links.create')"
        :disabled="isOffline"
        @click="emit('create')"
      />
      <p class="text-sm text-muted">{{ t('sharing.links.defaults') }}</p>
    </div>

    <details v-if="pastLinks.length > 0">
      <summary class="text-sm font-bold cursor-pointer">
        {{ t('sharing.links.past') }}
      </summary>
      <ul class="mt-2 space-y-1">
        <li
          v-for="link in pastLinks"
          :key="link.id"
          class="flex flex-wrap gap-2 text-sm text-muted"
        >
          <span>{{ statusLabel(link) }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ formatDate(link.expiresAt) }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ t('sharing.links.uses', { used: link.uses, max: link.maxUses }) }}</span>
        </li>
      </ul>
    </details>
  </section>
</template>
