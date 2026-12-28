import type { Space } from '../../types/v6'
import type { SharingSupabaseClient } from '../services/sharing'
import type {
  SharingLinkView,
  SharingMemberView,
  SharingRequestView
} from '../../types/sharing'
import {
  approveShareRequest,
  createShareLink,
  loadSpaceSharing,
  rejectShareRequest,
  removeShareMember,
  revokeShareLink,
  rotateShareKey,
  rotateShareLink,
  updateShareAlias
} from '../services/space-sharing'
import type {
  SpaceShareRecord,
  SpaceSharingContext
} from '../services/space-sharing'
import { leaveSharedSpace } from '../services/shared-spaces'
import { useDatabase } from './useDatabase'
import { supabaseUserId } from '../utils/auth'
import { isMissingRpcError } from '../services/sharing'
import { loadPassphraseKey } from '../utils/passphrase-cache'
import { useSpacesStore } from '../stores/spaces'
import { useSubscriptionStore } from '../stores/subscription'

/**
 * State for the real ShareDialog: publishes the Space on first open, then
 * loads members, requests and links from the server. Mutations are explicit
 * calls, never queued, so the dialog can disable them while offline.
 */
export function useSpaceSharing() {
  const client = useSupabaseClient() as unknown as SharingSupabaseClient
  const user = useSupabaseUser()
  const database = useDatabase().db
  const baseUrl = useAppBaseUrl()
  const online = useOnline()
  const spacesStore = useSpacesStore()
  const subscription = useSubscriptionStore()
  const { t } = useI18n()
  const toast = useToast()
  const { openConfirmation } = useConfirmation()

  const isLoading = ref(false)
  const error = ref<string | null>(null)
  const members = ref<SharingMemberView[]>([])
  const requests = ref<SharingRequestView[]>([])
  const activeLinks = ref<SharingLinkView[]>([])
  const activeLink = computed<SharingLinkView | null>(
    () => activeLinks.value[0] ?? null
  )
  const pastLinks = ref<SharingLinkView[]>([])
  const isOwner = ref(true)
  const space = ref<Space | null>(null)
  const ownMembershipId = ref<string | null>(null)

  let context: SpaceSharingContext | null = null
  let share: SpaceShareRecord | null = null

  const isOffline = computed(() => !online.value)
  /** Ticket 04 renders the upgrade CTA for this state. */
  const requiresSubscription = computed(
    () => error.value === 'subscription_required'
  )

  function mapError(cause: unknown): string {
    if (isMissingRpcError(cause)) return 'schema_outdated'
    const code =
      cause instanceof Error ? cause.message.toLowerCase() : 'failed'
    if (code.includes('subscription_required')) return 'subscription_required'
    if (code.includes('not_authenticated')) return 'auth_required'
    if (code.includes('space_not_found')) return 'failed'
    return 'failed'
  }

  async function load(): Promise<void> {
    if (!space.value) return
    isLoading.value = true
    error.value = null

    try {
      const userId = supabaseUserId(user.value)
      if (!userId) {
        error.value = 'auth_required'
        return
      }
      const wrappingKey = await loadPassphraseKey()
      if (!wrappingKey) {
        error.value = 'locked'
        return
      }

      const stored = (await database.spaces.get(space.value.id)) ?? null
      const target = stored ?? space.value
      context = {
        client,
        database,
        userId,
        space: { id: target.id, name: target.name, color: target.color },
        wrappingKey,
        baseUrl,
        ...(subscription.loaded
          ? { hasSyncAccess: subscription.hasSyncAccess }
          : {})
      }

      const view = await loadSpaceSharing(context)
      share = view.share
      members.value = view.members
      requests.value = view.requests
      activeLinks.value = view.activeLinks
      pastLinks.value = view.pastLinks
      isOwner.value = view.isOwner
      ownMembershipId.value =
        view.members.find((member) => member.isYou)?.membershipId ?? null
    } catch (cause) {
      console.error('[sharing] Failed to load Space sharing:', cause)
      error.value = mapError(cause)
    } finally {
      isLoading.value = false
    }
  }

  async function open(target: Space): Promise<void> {
    space.value = target
    members.value = []
    requests.value = []
    activeLinks.value = []
    pastLinks.value = []
    await load()
  }

  async function refresh(): Promise<void> {
    await load()
  }

  async function createLink(): Promise<void> {
    if (!context || !share) return
    error.value = null
    try {
      share = await createShareLink(context, share)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  async function rotateLink(invitationId: string): Promise<void> {
    if (!context || !share) return
    error.value = null
    try {
      share = await rotateShareLink(context, share, invitationId)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  async function revokeLink(invitationId?: string): Promise<void> {
    if (!context || !share) return
    error.value = null
    try {
      share = await revokeShareLink(context, share, invitationId)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  async function approve(requestId: string): Promise<void> {
    error.value = null
    try {
      await approveShareRequest(client, requestId)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  async function reject(requestId: string): Promise<void> {
    error.value = null
    try {
      await rejectShareRequest(client, requestId)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  async function removeMember(membershipId: string): Promise<void> {
    if (!context || !share) return
    error.value = null
    try {
      share = await removeShareMember(context, share, membershipId)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  async function rotateKey(): Promise<void> {
    if (!context || !share) return
    error.value = null
    try {
      share = await rotateShareKey(context, share)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  async function updateAlias(
    membershipId: string,
    alias: string
  ): Promise<void> {
    error.value = null
    try {
      await updateShareAlias(client, membershipId, alias)
      await load()
    } catch (cause) {
      error.value = mapError(cause)
    }
  }

  /**
   * Leaves the Space and freezes the local copy. There is no membership left to
   * load afterwards, so the dialog state is cleared instead of reloaded.
   */
  async function leave(): Promise<boolean> {
    if (!context || !space.value || !ownMembershipId.value) return false
    error.value = null
    try {
      await leaveSharedSpace(context, {
        spaceId: space.value.id,
        membershipId: ownMembershipId.value
      })
      members.value = []
      requests.value = []
      activeLinks.value = []
      pastLinks.value = []
      isOwner.value = false
      share = null
      ownMembershipId.value = null
      return true
    } catch (cause) {
      error.value = mapError(cause)
      return false
    }
  }

  /**
   * Deletes the Space locally first, offline included: the tombstone is what
   * the sync publishes, so this never waits for the server. The share record
   * stays until the tombstone is pushed, which is how the pass knows the Space
   * is published.
   */
  async function deleteSpace(): Promise<void> {
    if (!space.value) return
    error.value = null
    await spacesStore.removeSpace(space.value.id)
    share = null
  }

  /**
   * Leaving from the menu or from the members list: confirm, drop the
   * membership and, when the left Space was the current one, land on the next
   * Space. Callers only have to close what they opened.
   */
  async function leaveSpace(
    target: Space,
    options: { confirm?: boolean } = {}
  ): Promise<boolean> {
    if (options.confirm !== false) {
      const confirmed = await openConfirmation({
        title: t('sharing.members.leave_confirm', { space: target.name }),
        description: t('sharing.members.leave_body'),
        confirmMessage: t('sharing.members.leave')
      })
      if (!confirmed) return false
    }

    // A device that has not opened the sharing view yet has no membership id.
    if (space.value?.id !== target.id) await open(target)
    if (error.value) {
      notifyError()
      return false
    }

    const left = await leave()
    if (!left) {
      notifyError()
      return false
    }

    if (spacesStore.currentSpace?.id === target.id) {
      const next = spacesStore.spaces.find(
        (context) => context.id !== target.id
      )
      if (next) await spacesStore.setCurrentSpace(next)
    }
    return true
  }

  /** One toast per failure: the dialogs also show `error` inline. */
  function notifyError(): void {
    toast.add({
      title: t(`sharing.errors.${error.value ?? 'failed'}`),
      icon: 'i-iconoven-alert-triangle'
    })
  }

  return {
    isLoading: readonly(isLoading),
    error: readonly(error),
    members: readonly(members),
    requests: readonly(requests),
    activeLink,
    activeLinks: readonly(activeLinks),
    pastLinks: readonly(pastLinks),
    isOwner: readonly(isOwner),
    isOffline,
    requiresSubscription,
    open,
    refresh,
    createLink,
    rotateLink,
    revokeLink,
    approve,
    reject,
    removeMember,
    rotateKey,
    updateAlias,
    leave,
    leaveSpace,
    deleteSpace,
    notifyError
  }
}
