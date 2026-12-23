import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useNow } from '@vueuse/core'
import { clearJoinIntent } from '../utils/join'
import { useDocumentsStore } from '../stores/documents'
import { useJoinStore } from '../stores/join'
import { useSpacesStore } from '../stores/spaces'
import { selectCloseDeadlines, selectSharedNotifications } from '../utils/dashboard'
import { buildHomeItem } from '../utils/home-item'
import type { HomeItemContext, HomeRow } from '../utils/home-item'

/**
 * The deadlines and shared-space notices shown on the Notifications page.
 * The shell uses the same feed so the counter on the bell always matches the
 * rows the page renders.
 */
export function useNotificationFeed() {
  const { locale } = useI18n()
  const spacesStore = useSpacesStore()
  const { spaces } = storeToRefs(spacesStore)
  const joinStore = useJoinStore()
  const { invitationStatus } = storeToRefs(joinStore)
  // The feed belongs to the active Space: reuse the Space-scoped Documents
  // store so deadlines never leak content from other Spaces.
  const documentsStore = useDocumentsStore()
  const { documents } = storeToRefs(documentsStore)

  /** Recompute the date windows while the app stays open across midnight. */
  const now = useNow({ interval: 60_000 })
  const itemContext = computed<HomeItemContext>(() => ({
    now: now.value.getTime(),
    locale: locale.value
  }))

  const deadlines = computed(() =>
    selectCloseDeadlines(documents.value, itemContext.value.now)
  )

  const notifications = computed(() => {
    const ownerSpaceIds = new Set(
      spaces.value
        .filter((space) => spacesStore.spaceKind(space.id) === 'owner')
        .map((space) => space.id)
    )

    return selectSharedNotifications({
      spaces: spaces.value,
      ownerSpaceIds,
      pendingRequests: spacesStore.pendingRequestCounts,
      readOnlySpaceIds: spacesStore.readOnlySpaceIds,
      invitationStatus: invitationStatus.value
    })
  })

  /** Removes the rejected-invitation notice from the feed. */
  function dismissInvitation(): void {
    clearJoinIntent()
    joinStore.setInvitationStatus(null)
  }

  const deadlineRows = computed<HomeRow[]>(() =>
    deadlines.value.map((document) =>
      buildHomeItem({ kind: 'deadline', document }, itemContext.value)
    )
  )

  const notificationRows = computed<HomeRow[]>(() =>
    notifications.value.map((notification) =>
      buildHomeItem({ kind: 'notification', notification }, itemContext.value)
    )
  )

  /** One count per row the Notifications page shows. */
  const count = computed(
    () => deadlineRows.value.length + notificationRows.value.length
  )

  return {
    itemContext,
    deadlines,
    notifications,
    deadlineRows,
    notificationRows,
    count,
    dismissInvitation
  }
}
