<script setup lang="ts">
import type { SharingLinkView } from '../../../types/sharing'
import { useClipboardCopy } from '../../composables/useClipboardCopy'

const props = defineProps<{
  activeLinks?: SharingLinkView[]
  /** Legacy single-link prop, still accepted by older callers. */
  activeLink?: SharingLinkView | null
  isOffline: boolean
}>()

const emit = defineEmits<{
  (event: 'create'): void
  (event: 'revoke', invitationId: string): void
}>()

const { t } = useI18n()
const { copy } = useClipboardCopy()

const links = computed(
  () =>
    props.activeLinks ??
    (props.activeLink ? [props.activeLink] : [])
)

async function copyLink(link: SharingLinkView) {
  if (!link.url) return
  await copy(link.url, {
    successTitle: t('sharing.links.copied'),
    errorTitle: t('sharing.error')
  })
}
</script>

<template>
  <section class="space-y-3">
    <UButton
      block
      size="xl"
      icon="i-iconoven-plus"
      :label="t('sharing.links.create')"
      :disabled="isOffline"
      @click="emit('create')"
    />

    <ul v-if="links.length > 0" class="space-y-2" :aria-label="t('sharing.links.title')">
      <li
        v-for="(link, index) in links"
        :key="link.id"
        class="flex items-center gap-2 p-3 rounded-xl bg-elevated/80"
      >
        <code
          v-if="link.url"
          class="min-w-0 flex-1 truncate text-sm"
          :title="link.url"
        >{{ link.url }}</code>
        <span v-else class="min-w-0 flex-1 truncate text-sm text-muted">
          {{ t('sharing.links.no_token') }}
        </span>
        <UButton
          v-if="link.url"
          size="lg"
          variant="ghost"
          color="neutral"
          icon="i-iconoven-copy"
          :aria-label="t('sharing.links.copy_index', { index: index + 1 })"
          :title="t('sharing.links.copy_index', { index: index + 1 })"
          @click="copyLink(link)"
        />
        <UButton
          size="lg"
          variant="ghost"
          color="error"
          icon="i-iconoven-trash"
          :aria-label="t('sharing.links.revoke_index', { index: index + 1 })"
          :title="t('sharing.links.revoke_index', { index: index + 1 })"
          :disabled="isOffline"
          @click="emit('revoke', link.id)"
        />
      </li>
    </ul>
  </section>
</template>
