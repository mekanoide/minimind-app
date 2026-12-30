<script lang="ts" setup>
import { useAppStore } from '../../stores/app'
import { useSpacesStore } from '../../stores/spaces'

const appStore = useAppStore()
const spacesStore = useSpacesStore()
const supabaseConfigured = useRuntimeConfig().public.supabaseConfigured
const user = useSupabaseUser()
const supabase = useSupabaseClient()
const { syncAll } = useSpaceContentSync()
const toast = useToast()
const { t } = useI18n()

const retryingSync = ref(false)
const hasActiveSession = ref(false)
const signedIn = computed(() => user.value !== null || hasActiveSession.value)
const panel = useTemplateRef<HTMLElement>('panel')
const titleId = useId()

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

function trapFocus(event: KeyboardEvent): void {
  const root = panel.value
  if (!root) return
  const focusable = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.offsetParent !== null || element === document.activeElement
  )
  if (focusable.length === 0) return
  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  if (!root.contains(document.activeElement)) {
    event.preventDefault()
    first.focus()
    return
  }
  if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(async () => {
  panel.value?.focus({ preventScroll: true })
  if (user.value) {
    hasActiveSession.value = true
    return
  }
  const { data } = await supabase.auth.getSession()
  hasActiveSession.value = !!data.session
})

async function hasSession(): Promise<boolean> {
  if (signedIn.value) return true
  const { data } = await supabase.auth.getSession()
  hasActiveSession.value = !!data.session
  return hasActiveSession.value
}

function handleLogin() {
  appStore.finishOnboarding()
  navigateTo('/auth')
}

async function handleFinishOnboarding() {
  appStore.finishOnboarding()
  const space = await spacesStore.ensureDefaultSpace(t('contexts.defaults.life'))
  if (space) {
    await spacesStore.setCurrentSpace(space)
  }
}

/**
 * A signed-in account can land here when its Spaces could not be fetched from
 * the server (for example after a transient network failure). Retrying sync
 * gives it a way out instead of sending the user through the sign-in loop
 * again. A truly empty account gets its first Space.
 */
async function handleCloudAction() {
  if (retryingSync.value) return

  if (!supabaseConfigured) {
    toast.add({
      title: t('auth.error'),
      description: t('onboarding.sync_error'),
      color: 'error',
      icon: 'i-iconoven-alert-circle'
    })
    return
  }

  if (!(await hasSession())) {
    handleLogin()
    return
  }

  retryingSync.value = true
  appStore.setStartupError(null)
  try {
    const result = await syncAll({ announce: false })
    if (!result.success) {
      throw new Error(result.error ?? 'sync_failed')
    }
    const space =
      spacesStore.currentSpace ??
      (await spacesStore.ensureDefaultSpace(t('contexts.defaults.life')))
    if (!space) throw new Error('no_space')
    appStore.finishOnboarding()
  } catch (error) {
    console.error('[onboarding] Sync failed:', error)
    appStore.setStartupError('onboarding.sync_error')
    toast.add({
      title: t('auth.error'),
      description: t('onboarding.sync_error'),
      color: 'error',
      icon: 'i-iconoven-alert-circle'
    })
  } finally {
    retryingSync.value = false
  }
}

async function handleSignOut() {
  if (retryingSync.value) return
  const logout = useLogout()
  await logout.requestSignOut()
}
</script>

<template>
  <section
    ref="panel"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="titleId"
    tabindex="-1"
    class="fixed z-50 inset-0 bg-default/80 p-4 backdrop-blur-xl overflow-y-auto"
    @keydown.tab="trapFocus"
  >
    <div class="mx-auto max-w-2xl">
      <LogoIcon class="h-12 my-8 text-primary dark:text-primary mx-auto" aria-hidden="true" />

      <template v-if="!signedIn">
        <h1 :id="titleId" class="text-4xl font-bold mb-2">
          {{ $t('onboarding.title') }}
        </h1>
        <h2 class="font-bold text-2xl">{{ $t('onboarding.subtitle') }}</h2>
        <p v-for="(p, index) in $tm('onboarding.description')" :key="index" class="my-4">
          {{ $rt(p) }}
        </p>
        <div class="flex gap-4 mt-12 flex-col md:flex-row">
          <div class="flex-1 space-y-4">
            <UButton
              color="primary"
              variant="outline"
              size="xl"
              class="w-full"
              :label="$t('onboarding.start_offline')"
              @click="handleFinishOnboarding"
            />
          </div>
          <div class="flex-1 space-y-4">
            <UButton
              color="primary"
              variant="solid"
              class="w-full"
              size="xl"
              :label="$t('onboarding.start_cloud')"
              @click="handleCloudAction"
            />
          </div>
        </div>
      </template>

      <template v-else>
        <h1 :id="titleId" class="text-2xl font-bold mb-4">
          {{ $t('onboarding.sync_pending_title') }}
        </h1>
        <p class="my-4">{{ $t('onboarding.sync_pending_description') }}</p>
        <p
          v-if="appStore.startupError"
          role="alert"
          class="my-4 rounded-xl bg-error/10 p-4 text-sm text-error"
        >
          {{ $t(appStore.startupError) }}
        </p>
        <UButton
          block
          size="xl"
          color="primary"
          icon="i-iconoven-refresh"
          class="mt-8"
          :label="$t('onboarding.retry_sync')"
          :loading="retryingSync"
          @click="handleCloudAction"
        />
        <UButton
          block
          variant="link"
          color="neutral"
          class="mt-4 justify-center"
          :label="$t('auth.logout')"
          :disabled="retryingSync"
          @click="handleSignOut"
        />
      </template>
    </div>
  </section>
</template>
