import { computed, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { useSpaceSyncStatusStore } from '../stores/spaceSyncStatus'

export type SpaceSyncView = {
  icon: string
  class?: string
  label: string
  /** Longer explanation for tooltips and the popover when the label needs context. */
  detail?: string
}

/**
 * What the global sync control should show for one Space, or null while the
 * last pass has nothing to report. The mapping lives here so every sync
 * surface reads the same icons and wording.
 */
export function useSpaceSyncView(spaceId: MaybeRefOrGetter<string | null | undefined>) {
  const { t } = useI18n()
  const statusStore = useSpaceSyncStatusStore()

  return computed<SpaceSyncView | null>(() => {
    const id = toValue(spaceId)
    if (!id) return null

    const current = statusStore.statusFor(id)
    switch (current.phase) {
      case 'syncing':
        return {
          icon: 'i-iconoven-spinner',
          class: 'animate-spin opacity-70',
          label: t('spaces.sync.syncing')
        }
      case 'offline':
        return {
          icon: 'i-iconoven-desktop-and-laptop',
          class: 'opacity-70',
          label: t('spaces.sync.offline'),
          detail: t('spaces.sync.offline_detail')
        }
      case 'error':
        if (current.errorKey === 'sharing.errors.locked') {
          return {
            icon: 'i-iconoven-lock',
            class: 'text-warning',
            label: t('spaces.sync.locked'),
            detail: t('spaces.sync.locked_detail')
          }
        }
        return {
          icon: 'i-iconoven-alert-triangle',
          class: 'text-error',
          label: t('spaces.sync.error'),
          detail: t('spaces.sync.error_detail')
        }
      case 'subscription':
        return {
          icon: 'i-iconoven-cloud-off',
          class: 'opacity-70',
          label: t('spaces.sync.subscription'),
          detail: t('spaces.sync.subscription_detail')
        }
      case 'unreadable':
        return {
          icon: 'i-iconoven-lock',
          class: 'text-warning',
          label:
            current.unreadable > 0
              ? t('spaces.sync.unreadable', { count: current.unreadable })
              : t('spaces.sync.key_missing'),
          detail:
            current.unreadable > 0
              ? t('spaces.sync.unreadable_detail', { count: current.unreadable })
              : t('spaces.sync.key_missing_detail')
        }
      default:
        return null
    }
  })
}
