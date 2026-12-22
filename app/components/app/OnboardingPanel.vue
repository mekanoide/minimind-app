<script lang="ts" setup>
import { useAppStore } from '../../stores/app'
import { useSpacesStore } from '../../stores/spaces'

const appStore = useAppStore()
const spacesStore = useSpacesStore()
const user = useSupabaseUser()
const supabase = useSupabaseClient()
const { syncAll } = useSpaceContentSync()
const toast = useToast()
const { t } = useI18n()

const retryingSync = ref(false)
const hasActiveSession = ref(false)
const signedIn = computed(() => user.value !== null || hasActiveSession.value)

onMounted(async () => {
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

function handleMigrate() {
  appStore.finishOnboarding()
  navigateTo('/migrate')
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
  <section class="fixed z-50 inset-0 bg-default/80 p-4 backdrop-blur-xl overflow-y-auto">
    <div class="mx-auto max-w-2xl">
      <LogoIcon class="h-12 my-8 text-primary dark:text-primary mx-auto" />

      <template v-if="!signedIn">
        <h1 class="text-4xl font-bold mb-2">
          {{ $t('onboarding.title') }}
        </h1>
        <h2 class="font-bold text-2xl">{{ $t('onboarding.subtitle') }}</h2>
        <p v-for="(p, index) in $tm('onboarding.description')" :key="index" class="my-4">
          {{ $rt(p) }}
        </p>
        <div role="menu" class="flex gap-4 mt-12 flex-col md:flex-row">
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

        <UButton
          variant="link"
          color="neutral"
          class="mt-8 w-full justify-center"
          :label="$t('onboarding.migrate_old_account')"
          icon="i-iconoven-arrow-right"
          @click="handleMigrate"
        />
      </template>

      <template v-else>
        <h1 class="text-2xl font-bold mb-4">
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
    <footer><AppInstallPwaButton size="xl" /></footer>
  </section>
</template>
