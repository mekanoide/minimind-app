<script setup lang="ts">
import type {
  Invitation,
  JoinRequestRow,
  SharingSupabaseClient
} from '../services/sharing'
import {
  completeJoin,
  ensureSharingIdentity,
  findOwnJoinRequest,
  getJoinRequest,
  openJoinEnvelope,
  parseJoinLink,
  requestJoin,
  SharingError
} from '../services/sharing'
import { fingerprintHash, fingerprintWords } from '../utils/sharing-crypto'
import { adoptJoinedSpace } from '../services/shared-spaces'
import { watchJoinRequests } from '../services/sharing-realtime'
import type { RealtimeChange, SharingRealtimeClient } from '../services/sharing-realtime'
import { JOIN_INTENT_KEY, JOIN_REQUEST_KEY, readJoinIntent } from '../constants/join'
import { loadPassphraseKey } from '../utils/passphrase-cache'
import { supabaseUserId } from '../utils/auth'

definePageMeta({
  layout: 'headerless'
})

type JoinState =
  | 'loading'
  | 'logged_out'
  | 'locked'
  | 'request'
  | 'waiting'
  | 'approved'
  | 'completed'
  | 'rejected'
  | 'expired'
  | 'revoked'
  | 'exhausted'
  | 'rate_limited'
  | 'already_member'
  | 'invalid_link'

/** Realtime is primary; this catches a dropped channel. */
const POLL_FALLBACK_MS = 30_000
const MOCK_ALIAS = 'green owl'
const MOCK_FINGERPRINT = 'pine sable cloud hazel'
const MOCK_SPACE = 'Work'
const MOCK_STATES: JoinState[] = [
  'request',
  'waiting',
  'approved',
  'completed',
  'rejected',
  'expired',
  'revoked',
  'exhausted',
  'rate_limited',
  'already_member',
  'invalid_link',
  'logged_out',
  'locked'
]

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const user = useSupabaseUser()
const supabase = useSupabaseClient()
const client = supabase as unknown as SharingSupabaseClient
const database = useDatabase().db

const isMock = computed(
  () => import.meta.dev && route.query.mock !== undefined
)
const state = ref<JoinState>('loading')
const invitation = ref<Invitation | null>(null)
const alias = ref(MOCK_ALIAS)
const fingerprint = ref('')
const identity = ref<{ publicKey: string } | null>(null)
const requestId = ref<string | null>(null)
const isRequesting = ref(false)
const errorMessage = ref<string | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null
let stopWatching: (() => void) | null = null
/** Resolved in prepareIdentity; handleFinish needs it to wrap the joined DEK. */
let wrappingKey: CryptoKey | null = null

const completedSpaceName = ref('')
const completedSpace = computed(() => {
  if (isMock.value) return MOCK_SPACE
  return completedSpaceName.value || t('join.space_fallback')
})

onMounted(initialize)
onBeforeUnmount(cleanup)

// The page may mount before the Supabase session is restored; retry once the
// user appears so returning from /auth resumes the join instead of staying on
// the "logged out" screen.
watch(user, (value) => {
  if (value && state.value === 'logged_out') void initialize()
})

async function initialize() {
  const parsed = parseJoinLink(window.location.hash) ?? readJoinIntent()
  if (parsed) {
    invitation.value = parsed
    storeInvitation(parsed)
  }

  if (isMock.value) {
    alias.value = MOCK_ALIAS
    fingerprint.value = MOCK_FINGERPRINT
    state.value = mockStateFromQuery()
    return
  }

  if (!parsed) {
    state.value = 'invalid_link'
    return
  }
  if (!user.value) {
    state.value = 'logged_out'
    return
  }

  const ready = await prepareIdentity()
  if (!ready) return

  const storedRequest = sessionStorage.getItem(JOIN_REQUEST_KEY)
  if (storedRequest) {
    requestId.value = storedRequest
    startWatching()
    await checkStatus()
  }
}

async function prepareIdentity(): Promise<boolean> {
  const userId = supabaseUserId(user.value)
  if (!userId) {
    state.value = 'logged_out'
    return false
  }

  const key = await loadPassphraseKey()
  if (!key) {
    state.value = 'locked'
    return false
  }
  wrappingKey = key

  try {
    const resolved = await ensureSharingIdentity(
      client,
      userId,
      key
    )
    identity.value = resolved
    const hash = await fingerprintHash(resolved.publicKey)
    fingerprint.value = fingerprintWords(hash).join(' ')
    if (state.value === 'loading') state.value = 'request'
    return true
  } catch {
    state.value = 'locked'
    return false
  }
}

async function handleRequest() {
  if (isRequesting.value) return
  const trimmedAlias = alias.value.trim()
  if (!trimmedAlias) return

  if (isMock.value) {
    state.value = 'waiting'
    return
  }
  if (!invitation.value || !identity.value) return

  isRequesting.value = true
  errorMessage.value = null
  try {
    const id = await requestJoin(client, {
      invitationId: invitation.value.invitationId,
      alias: trimmedAlias,
      publicKey: identity.value.publicKey
    })
    requestId.value = id
    sessionStorage.setItem(JOIN_REQUEST_KEY, id)
    state.value = 'waiting'
    startWatching()
    startPolling()
  } catch (error) {
    const resumed = await resumeOwnRequest(error)
    if (!resumed) handleSharingError(error)
  } finally {
    isRequesting.value = false
  }
}

/**
 * A second request for the same invitation is a state to resume: the invitee
 * reloaded the link or asked from another tab, so the pending request is
 * adopted instead of showing an error.
 */
async function resumeOwnRequest(error: unknown): Promise<boolean> {
  const code = error instanceof SharingError ? error.code : ''
  const target = invitation.value
  if (code !== 'already_requested' || !target) return false

  const existing = await findOwnJoinRequest(client, target.invitationId).catch(
    () => null
  )
  if (!existing) return false

  requestId.value = existing.id
  sessionStorage.setItem(JOIN_REQUEST_KEY, existing.id)
  alias.value = existing.alias || alias.value
  applyRequestStatus(existing)
  startWatching()
  if (existing.status === 'pending') startPolling()
  return true
}

async function checkStatus() {
  if (isMock.value) {
    if (state.value === 'waiting') state.value = 'approved'
    return
  }
  if (!requestId.value) return

  try {
    const request = await getJoinRequest(client, requestId.value)
    if (!request) return
    applyRequestStatus(request)
  } catch {
    // Keep waiting; a transient network error is not a state change.
  }
}

function applyRequestStatus(request: JoinRequestRow) {
  if (request.status === 'approved') {
    state.value = 'approved'
  } else if (request.status === 'rejected') {
    state.value = 'rejected'
    clearPoll()
  } else if (request.status === 'expired') {
    state.value = 'expired'
    clearPoll()
  } else if (request.status === 'revoked') {
    state.value = 'revoked'
    clearPoll()
  } else if (request.status === 'completed') {
    state.value = 'completed'
    clearPoll()
  } else {
    state.value = 'waiting'
  }
}

async function handleFinish() {
  if (isMock.value) {
    state.value = 'completed'
    return
  }
  if (!invitation.value || !requestId.value || !identity.value) return

  errorMessage.value = null
  try {
    // The stored alias is the one the owner approved; `alias.value` can still
    // hold the prefill after a reload.
    const request = await getJoinRequest(client, requestId.value)
    const opened = await openJoinEnvelope(client, {
      requestId: requestId.value,
      invitationId: invitation.value.invitationId,
      token: invitation.value.token
    })
    const membershipId = await completeJoin(client, {
      requestId: requestId.value,
      dek: opened.dek,
      publicKey: identity.value.publicKey
    })
    await materializeJoinedSpace(request, membershipId, opened)
    sessionStorage.removeItem(JOIN_REQUEST_KEY)
    sessionStorage.removeItem(JOIN_INTENT_KEY)
    clearPoll()
    state.value = 'completed'
  } catch (error) {
    // A second click, or a reload right after the server committed, lands on a
    // request the server already completed: that is success, not an error.
    const request = await getJoinRequest(client, requestId.value).catch(
      () => null
    )
    if (request?.status === 'completed') {
      sessionStorage.removeItem(JOIN_REQUEST_KEY)
      sessionStorage.removeItem(JOIN_INTENT_KEY)
      clearPoll()
      state.value = 'completed'
      return
    }
    if (error instanceof SharingError) {
      handleSharingError(error)
      return
    }
    errorMessage.value = t('sharing.error')
  }
}

/**
 * Builds the local Space from the decrypted server metadata. A failure here
 * does not fail the join: the membership exists and `bootstrapSharedSpaces`
 * retries on the next app start.
 */
async function materializeJoinedSpace(
  request: JoinRequestRow | null,
  membershipId: string,
  opened: { dek: CryptoKey; epoch: number }
) {
  const userId = supabaseUserId(user.value)
  const key = wrappingKey
  if (!request || !key || !userId) return

  try {
    const adopted = await adoptJoinedSpace(
      { client, database, userId, wrappingKey: key },
      {
        spaceId: request.space_id,
        membershipId,
        alias: request.alias,
        dek: opened.dek,
        epoch: opened.epoch
      }
    )
    completedSpaceName.value = adopted.name
  } catch (cause) {
    console.warn('[sharing] Could not materialise the joined Space:', cause)
  }
}

function handleSharingError(error: unknown) {
  const code = error instanceof SharingError ? error.code : ''
  if (code === 'rejected') {
    state.value = 'rejected'
  } else if (code === 'invitation_expired') {
    state.value = 'expired'
  } else if (code === 'invitation_inactive') {
    state.value = 'revoked'
  } else if (code === 'invitation_exhausted') {
    state.value = 'exhausted'
  } else if (code === 'rate_limited') {
    state.value = 'rate_limited'
  } else if (code === 'already_member') {
    state.value = 'already_member'
  } else if (code === 'invitation_not_found') {
    state.value = 'invalid_link'
  } else {
    errorMessage.value = t('sharing.error')
  }
}

function startPolling() {
  clearPoll()
  pollTimer = setInterval(() => {
    void checkStatus()
  }, POLL_FALLBACK_MS)
}

function clearPoll() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

/**
 * Approval arrives over Realtime; the poll above is only a safety net for a
 * dropped channel. RLS scopes the stream to this account's request.
 */
function startWatching() {
  stopWatching?.()
  if (isMock.value || !requestId.value) return
  stopWatching = watchJoinRequests(
    supabase as unknown as SharingRealtimeClient,
    (change: RealtimeChange) => {
      if (change.eventType === 'DELETE') return
      if (change.new?.id !== requestId.value) return
      void checkStatus()
    }
  )
}

function cleanup() {
  clearPoll()
  stopWatching?.()
  stopWatching = null
}

async function handleGoToAuth() {
  if (invitation.value) storeInvitation(invitation.value)
  await navigateTo({ path: '/auth', query: { redirect: '/join' } })
}

async function copyFingerprint() {
  if (!fingerprint.value) return
  try {
    await navigator.clipboard.writeText(fingerprint.value)
    toast.add({ title: t('sharing.copied'), icon: 'i-mingcute-check-line' })
  } catch {
    toast.add({ title: t('sharing.error'), icon: 'i-mingcute-alert-line' })
  }
}

function storeInvitation(value: Invitation) {
  sessionStorage.setItem(JOIN_INTENT_KEY, JSON.stringify(value))
}

function mockStateFromQuery(): JoinState {
  const value = String(route.query.mock ?? 'request') as JoinState
  return MOCK_STATES.includes(value) ? value : 'request'
}

function setMockState(value: JoinState) {
  state.value = value
}
</script>

<template>
  <main class="px-4 py-8 w-full max-w-lg mx-auto space-y-6">
    <header class="space-y-2">
      <NuxtLink to="/" :aria-label="$t('back_home')" :title="$t('back_home')">
        <LogoIcon class="h-12 text-primary mx-auto mb-4" />
      </NuxtLink>
      <h1 class="text-xl font-bold">{{ $t('join.title') }}</h1>
      <p class="text-sm text-muted">{{ $t('join.invited') }}</p>
    </header>

    <p v-if="errorMessage" role="alert" class="text-sm text-error">
      {{ errorMessage }}
    </p>

    <section v-if="state === 'loading'" class="flex justify-center py-12">
      <UIcon name="i-mingcute-loading-line" class="animate-spin text-2xl" />
    </section>

    <section v-else-if="state === 'invalid_link'" class="space-y-4">
      <p>{{ $t('join.invalid_link') }}</p>
      <UButton block size="xl" to="/" :label="$t('back_home')" />
    </section>

    <section v-else-if="state === 'logged_out'" class="space-y-4">
      <p class="text-sm text-muted">{{ $t('join.sign_in_body') }}</p>
      <UButton
        block
        size="xl"
        :label="$t('join.sign_in')"
        @click="handleGoToAuth"
      />
      <UButton
        block
        size="xl"
        variant="outline"
        color="neutral"
        :label="$t('join.create_account')"
        @click="handleGoToAuth"
      />
    </section>

    <section v-else-if="state === 'locked'" class="space-y-4">
      <h2 class="text-lg font-bold">{{ $t('join.locked') }}</h2>
      <p class="text-sm text-muted">{{ $t('join.locked_body') }}</p>
      <UButton
        block
        size="xl"
        :label="$t('join.sign_in')"
        @click="handleGoToAuth"
      />
    </section>

    <form
      v-else-if="state === 'request'"
      class="space-y-4"
      @submit.prevent="handleRequest"
    >
      <UFormField name="alias" :label="$t('join.alias')">
        <UInput
          v-model="alias"
          size="xl"
          class="w-full"
          :maxlength="64"
          autocomplete="off"
        />
      </UFormField>

      <div
        v-if="fingerprint"
        class="flex flex-wrap items-center gap-2 p-3 rounded-3xl bg-elevated/60"
      >
        <p class="text-xs text-muted">{{ $t('join.fingerprint') }}</p>
        <code class="text-xs break-all">{{ fingerprint }}</code>
        <UButton
          variant="ghost"
          color="neutral"
          size="sm"
          icon="i-mingcute-copy-2-line"
          :aria-label="$t('join.copy_fingerprint')"
          @click="copyFingerprint"
        />
      </div>

      <UButton
        type="submit"
        block
        size="xl"
        :label="$t('join.request')"
        :loading="isRequesting"
        :disabled="!alias.trim()"
      />
    </form>

    <section v-else-if="state === 'waiting'" class="space-y-4">
      <h2 class="text-lg font-bold">{{ $t('join.waiting') }}</h2>
      <p class="text-sm text-muted">{{ $t('join.waiting_body') }}</p>
      <div
        v-if="fingerprint"
        class="flex flex-wrap items-center gap-2 p-3 rounded-3xl bg-elevated/60"
      >
        <p class="text-xs text-muted">{{ $t('join.fingerprint') }}</p>
        <code class="text-xs break-all">{{ fingerprint }}</code>
        <UButton
          variant="ghost"
          color="neutral"
          size="sm"
          icon="i-mingcute-copy-2-line"
          :aria-label="$t('join.copy_fingerprint')"
          @click="copyFingerprint"
        />
      </div>
      <UButton
        block
        size="xl"
        variant="outline"
        color="neutral"
        :label="$t('join.check_status')"
        @click="checkStatus"
      />
    </section>

    <section v-else-if="state === 'approved'" class="space-y-4">
      <h2 class="text-lg font-bold">{{ $t('join.approved') }}</h2>
      <UButton
        block
        size="xl"
        :label="$t('join.finish')"
        @click="handleFinish"
      />
    </section>

    <section v-else-if="state === 'completed'" class="space-y-4">
      <h2 class="text-lg font-bold">
        {{ $t('join.completed', { space: completedSpace }) }}
      </h2>
      <UButton block size="xl" to="/" :label="$t('back_home')" />
    </section>

    <section v-else class="space-y-4">
      <p v-if="state === 'rejected'">{{ $t('join.rejected') }}</p>
      <p v-else-if="state === 'expired'">{{ $t('join.expired') }}</p>
      <p v-else-if="state === 'revoked'">{{ $t('join.revoked') }}</p>
      <p v-else-if="state === 'exhausted'">{{ $t('join.exhausted') }}</p>
      <p v-else-if="state === 'rate_limited'">{{ $t('join.rate_limited') }}</p>
      <p v-else-if="state === 'already_member'">
        {{ $t('join.already_member') }}
      </p>
      <UButton block size="xl" to="/" :label="$t('back_home')" />
    </section>

    <section
      v-if="isMock"
      class="flex flex-wrap gap-2 pt-4 border-t border-default"
      aria-label="Mock join state"
    >
      <UButton
        v-for="mockState in MOCK_STATES"
        :key="mockState"
        size="sm"
        variant="outline"
        color="neutral"
        :label="mockState"
        @click="setMockState(mockState)"
      />
    </section>
  </main>
</template>
