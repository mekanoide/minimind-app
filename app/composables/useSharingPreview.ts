import type {
  SharingLinkView,
  SharingMemberView,
  SharingRequestView
} from '../../types/sharing'

/**
 * Deterministic mock state for the sharing UI preview and the mock `/join`
 * flow. It is not persisted and never talks to Supabase; the real components
 * receive the same view models from `app/services/sharing.ts`.
 */

export type SharingPreviewMode =
  | 'owner'
  | 'member'
  | 'read_only'
  | 'offline'
  | 'empty'

const OWNER_FINGERPRINT = 'ember blue stone river'
const MEMBER_FINGERPRINT = 'otter moss tide wren'
const REQUEST_FINGERPRINT = 'pine sable cloud hazel'

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString()
}

/** Uses the current origin so the mock link works on localhost and staging. */
function joinOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return 'https://app.minimind.es'
}

function seedMembers(mode: SharingPreviewMode): SharingMemberView[] {
  if (mode === 'empty') {
    return [
      {
        membershipId: 'm-owner',
        alias: 'blue fox',
        role: 'owner',
        joinedAt: isoDaysFromNow(-30),
        fingerprint: OWNER_FINGERPRINT,
        isYou: true
      }
    ]
  }

  const owner: SharingMemberView = {
    membershipId: 'm-owner',
    alias: 'blue fox',
    role: 'owner',
    joinedAt: isoDaysFromNow(-30),
    fingerprint: OWNER_FINGERPRINT,
    isYou: mode !== 'member' && mode !== 'read_only'
  }
  const member: SharingMemberView = {
    membershipId: 'm-member',
    alias: 'green owl',
    role: 'member',
    joinedAt: isoDaysFromNow(-14),
    fingerprint: MEMBER_FINGERPRINT,
    isYou: mode === 'member' || mode === 'read_only'
  }
  return [owner, member]
}

function seedRequests(mode: SharingPreviewMode): SharingRequestView[] {
  if (mode !== 'owner' && mode !== 'offline') return []
  return [
    {
      id: 'r-1',
      alias: 'green owl',
      fingerprint: REQUEST_FINGERPRINT,
      requestedAt: isoDaysFromNow(-1),
      status: 'pending'
    },
    {
      id: 'r-2',
      alias: 'teal elk',
      fingerprint: 'maple reed fern wren',
      requestedAt: isoDaysFromNow(-3),
      status: 'approved'
    }
  ]
}

function seedLink(mode: SharingPreviewMode): SharingLinkView | null {
  if (mode !== 'owner' && mode !== 'offline') return null
  return {
    id: 'invitation-1',
    status: 'active',
    expiresAt: isoDaysFromNow(7),
    uses: 3,
    maxUses: 5,
    url: `${joinOrigin()}/join#invitation-1:mock-token`
  }
}

function seedPastLinks(mode: SharingPreviewMode): SharingLinkView[] {
  if (mode !== 'owner') return []
  return [
    {
      id: 'invitation-0',
      status: 'revoked',
      expiresAt: isoDaysFromNow(-7),
      uses: 5,
      maxUses: 5,
      url: `${joinOrigin()}/join#invitation-0:mock-token`
    }
  ]
}

export function useSharingPreview() {
  const mode = ref<SharingPreviewMode>('owner')
  const spaceName = ref('Work')
  const members = ref<SharingMemberView[]>(seedMembers('owner'))
  const requests = ref<SharingRequestView[]>(seedRequests('owner'))
  const activeLink = ref<SharingLinkView | null>(seedLink('owner'))
  const pastLinks = ref<SharingLinkView[]>(seedPastLinks('owner'))
  const keyEpoch = ref(1)
  const deleted = ref(false)

  const isOwner = computed(
    () => mode.value === 'owner' || mode.value === 'offline' || mode.value === 'empty'
  )
  const isMember = computed(() => mode.value === 'member')
  const isReadOnly = computed(() => mode.value === 'read_only')
  const isOffline = computed(() => mode.value === 'offline')
  const isShared = computed(
    () =>
      members.value.length > 1 ||
      requests.value.length > 0 ||
      activeLink.value !== null
  )
  const pendingRequests = computed(() =>
    requests.value.filter((request) => request.status === 'pending')
  )
  const approvedRequests = computed(() =>
    requests.value.filter((request) => request.status === 'approved')
  )

  function setMode(value: SharingPreviewMode): void {
    mode.value = value
    deleted.value = false
    members.value = seedMembers(value)
    requests.value = seedRequests(value)
    activeLink.value = seedLink(value)
    pastLinks.value = seedPastLinks(value)
    keyEpoch.value = 1
  }

  function approveRequest(id: string): void {
    const request = requests.value.find((item) => item.id === id)
    if (!request) return
    request.status = 'approved'
  }

  function rejectRequest(id: string): void {
    requests.value = requests.value.filter((item) => item.id !== id)
  }

  function removeMember(membershipId: string): void {
    members.value = members.value.filter(
      (member) => member.membershipId !== membershipId
    )
  }

  function updateAlias(membershipId: string, alias: string): void {
    const member = members.value.find((item) => item.membershipId === membershipId)
    if (member) member.alias = alias.trim()
  }

  function createLink(): void {
    activeLink.value = {
      id: crypto.randomUUID(),
      status: 'active',
      expiresAt: isoDaysFromNow(7),
      uses: 0,
      maxUses: 5,
      url: `${joinOrigin()}/join#${crypto.randomUUID()}:mock-token`
    }
  }

  function revokeLink(): void {
    if (!activeLink.value) return
    pastLinks.value = [
      { ...activeLink.value, status: 'revoked' },
      ...pastLinks.value
    ]
    activeLink.value = null
  }

  function rotateLink(): void {
    revokeLink()
    createLink()
  }

  function rotateKey(): void {
    keyEpoch.value += 1
  }

  function deleteSpace(): void {
    deleted.value = true
    activeLink.value = null
    requests.value = []
  }

  return {
    mode,
    spaceName,
    members,
    requests,
    pendingRequests,
    approvedRequests,
    activeLink,
    pastLinks,
    keyEpoch,
    deleted,
    isOwner,
    isMember,
    isReadOnly,
    isOffline,
    isShared,
    setMode,
    approveRequest,
    rejectRequest,
    removeMember,
    updateAlias,
    createLink,
    revokeLink,
    rotateLink,
    rotateKey,
    deleteSpace
  }
}
