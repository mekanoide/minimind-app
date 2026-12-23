<script setup lang="ts">
import type { SharingLinkView } from '../../../types/sharing'
import { useClipboardCopy } from '../../composables/useClipboardCopy'

const props = defineProps<{
  activeLinks?: SharingLinkView[]
  /** Legacy single-link prop, still accepted by older callers. */
  activeLink?: SharingLinkView | null
  pastLinks: SharingLinkView[]
  isOffline: boolean
}>()

const emit = defineEmits<{
  (event: 'create'): void
  (event: 'rotate', invitationId: string): void
  (event: 'revoke', invitationId: string): void
}>()

const { t } = useI18n()
const { copy } = useClipboardCopy()

const links = computed(
  () =>
    props.activeLinks ??
    (props.activeLink ? [props.activeLink] : [])
)

type LinkConfirmation = {
  invitationId: string
  action: 'rotate' | 'revoke'
}

const confirmation = ref<LinkConfirmation | null>(null)

watch(links, () => {
  confirmation.value = null
})

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

function statusLabel(link: SharingLinkView): string {
  return link.status === 'expired' ? t('sharing.links.expired') : t('sharing.links.revoked')
}

async function copyLink(link: SharingLinkView) {
  if (!link.url) return
  await copy(link.url, {
    successTitle: t('sharing.links.copied'),
    errorTitle: t('sharing.error')
  })
}

function askConfirmation(link: SharingLinkView, action: LinkConfirmation['action']) {
  if (props.isOffline) return
  confirmation.value = { invitationId: link.id, action }
}

function confirm(link: SharingLinkView) {
  const pending = confirmation.value
  if (!pending || pending.invitationId !== link.id || props.isOffline) return
  confirmation.value = null
  emit(pending.action, link.id)
}

function isConfirming(link: SharingLinkView, action: LinkConfirmation['action']): boolean {
  return (
    confirmation.value?.invitationId === link.id &&
    confirmation.value.action === action
  )
}
</script>

<template>
  <section class="space-y-4 p-4 rounded-xl bg-elevated/80">
    <h3 class="text-base font-bold">{{ t('sharing.links.title') }}</h3>

    <p v-if="isOffline" class="text-sm text-error">
      {{ t('sharing.offline') }}
    </p>

    <div v-if="links.length > 0" class="space-y-3">
      <article
        v-for="link in links"
        :key="link.id"
        class="space-y-3 p-3 rounded-xl border border-default/60"
      >
        <p class="text-sm text-muted">
          {{ t('sharing.links.expires', { date: formatDate(link.expiresAt) }) }}
          ·
          {{ t('sharing.links.uses', { used: link.uses, max: link.maxUses }) }}
        </p>
        <code v-if="link.url" class="block text-sm break-all">{{ link.url }}</code>
        <p v-else class="text-sm text-muted">{{ t('sharing.links.no_token') }}</p>
        <div
          v-if="confirmation?.invitationId === link.id"
          class="space-y-3 p-3 rounded-xl bg-elevated"
          role="group"
          :aria-label="
            isConfirming(link, 'revoke')
              ? t('sharing.links.revoke')
              : t('sharing.links.rotate')
          "
        >
          <p class="text-sm">
            {{
              isConfirming(link, 'revoke')
                ? t('sharing.links.revoke_confirm')
                : t('sharing.links.rotate_confirm')
            }}
          </p>
          <div class="flex flex-wrap gap-2">
            <UButton
              size="lg"
              variant="outline"
              color="neutral"
              icon="i-iconoven-close"
              :label="t('cancel')"
              @click="confirmation = null"
            />
            <UButton
              size="lg"
              :color="isConfirming(link, 'revoke') ? 'error' : 'primary'"
              :icon="
                isConfirming(link, 'revoke')
                  ? 'i-iconoven-close'
                  : 'i-iconoven-refresh'
              "
              :label="
                isConfirming(link, 'revoke')
                  ? t('sharing.links.revoke')
                  : t('sharing.links.rotate')
              "
              :disabled="isOffline"
              @click="confirm(link)"
            />
          </div>
        </div>
        <div v-else class="flex flex-wrap gap-2">
          <UButton
            v-if="link.url"
            size="lg"
            variant="outline"
            color="neutral"
            icon="i-iconoven-copy"
            :label="t('sharing.links.copy')"
            @click="copyLink(link)"
          />
          <UButton
            size="lg"
            variant="outline"
            color="neutral"
            icon="i-iconoven-refresh"
            :label="t('sharing.links.rotate')"
            :disabled="isOffline"
            @click="askConfirmation(link, 'rotate')"
          />
          <UButton
            size="lg"
            variant="ghost"
            color="error"
            icon="i-iconoven-close"
            :label="t('sharing.links.revoke')"
            :disabled="isOffline"
            @click="askConfirmation(link, 'revoke')"
          />
        </div>
      </article>
      <UButton
        block
        size="xl"
        icon="i-iconoven-plus"
        :label="t('sharing.links.create_additional')"
        :disabled="isOffline"
        @click="emit('create')"
      />
      <p class="text-sm text-muted">{{ t('sharing.links.sensitive') }}</p>
    </div>

    <div v-else class="space-y-3">
      <p class="text-sm text-muted">{{ t('sharing.links.empty') }}</p>
      <UButton
        block
        size="xl"
        icon="i-iconoven-plus"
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
