import { purgeAllObsoleteItems } from '../services/dbMaintenance'
import {
  activateAccountDatabase,
  carryOverLocalChanges,
  forgetLastAccount,
  getLastAccount,
  restoreLastAccountDatabase
} from '../services/db'
import { bootstrapSharedSpaces } from '../services/shared-spaces'
import type { SharingSupabaseClient } from '../services/sharing'
import { recoverV5SyncedContent } from '../services/v5-sync-recovery'
import { useEncryption } from '../composables/useEncryption'
import { loadPassphraseKey } from '../utils/passphrase-cache'
import { useAppStore } from '../stores/app'
import { useSpacesStore } from '../stores/spaces'
import { useLabelsStore } from '../stores/labels'

export default defineNuxtPlugin({
  name: 'init',
  async setup() {
    const supabase = useSupabaseClient()
    const { data } = await supabase.auth.getSession()
    const userId = data.session?.user?.id

    /*
     * Account-scoped storage (ticket 13): restore the signed-in account's DB
     * before any store reads. Without a session the local-only DB is active,
     * except on a private device that signed out: the kept account copy is
     * reopened so its content stays usable offline, with syncing stopped.
     */
    if (userId) {
      await activateAccountDatabase(userId)

      // The account DB starts empty: an upgrade that happens while signed in
      // would hide whichever edits were still waiting in the local outbox.
      // Copy them before sync queues the (now complete) account DB.
      try {
        const carried = await carryOverLocalChanges()
        if (carried) {
          console.info('[storage] carried over pending local changes', carried)
        }
      } catch (cause) {
        console.error(
          '[storage] could not carry over pending local changes:',
          cause
        )
      }
    } else {
      const { isShared } = useDeviceMode()
      const lastAccount = isShared.value ? null : getLastAccount()

      if (lastAccount && !(await restoreLastAccountDatabase(lastAccount))) {
        // A stale marker must not hide the local-only content behind an empty
        // account the user never had on this browser.
        forgetLastAccount(lastAccount)
      }
    }

    const appStore = useAppStore()
    const spacesStore = useSpacesStore()
    const labelsStore = useLabelsStore()

    /**
     * Sets up the PWA prompt event listener.
     * Adds an event listener for the 'beforeinstallprompt' event and prevents the default behavior.
     * Calls the 'setPwaPrompt' method of the 'appStore' object that allows the user to install the PWA.
     *
     * @listens window:beforeinstallprompt
     * @returns {void}
     */
    if (import.meta.client) {
      window.addEventListener('beforeinstallprompt', (event: Event) => {
        event.preventDefault()
        appStore.setPwaPrompt()
      })
    }

    /**
     * Check if onboarding has already been completed and initialize the app
     */
    await appStore.initializeApp()

    /* Clean up the database */
    await purgeAllObsoleteItems()

    /*
     * Recover the v5 rows only the server holds before the Spaces are
     * materialised: a row created on another device since the last sync is not
     * in this device's IndexedDB, and the local upgrade cannot see it.
     *
     * Phase 5 removes this pass together with the v5 tables.
     */
    if (userId) {
      const encryption = useEncryption()
      if (encryption.hasEncryptionKey()) {
        try {
          const recovered = await recoverV5SyncedContent({
            client: supabase as unknown as SharingSupabaseClient,
            database: useDatabase().db,
            decrypt: async (sealed) =>
              (await encryption.decryptPayloadWithFallback(sealed)).decrypted
          })
          if (recovered.ran) {
            console.info('[migration] Recovered v5 rows', recovered)
          }
        } catch (cause) {
          // The marker is not written on failure: retry on the next launch.
          console.warn(
            '[migration] Could not recover the v5 server rows:',
            cause
          )
        }
      }
    }

    /*
     * Materialise the shared Spaces before the navigation reads them: a new
     * device has memberships on the server and nothing local yet. A locked
     * device has no wrapping key, so it skips here and retries after unlock
     * (the auth page reloads).
     */
    const wrappingKey = userId ? await loadPassphraseKey() : null
    if (userId && wrappingKey) {
      try {
        const { materialized } = await bootstrapSharedSpaces({
          client: supabase as unknown as SharingSupabaseClient,
          database: useDatabase().db,
          userId,
          wrappingKey
        })
        if (materialized > 0) {
          console.info('[sharing] Materialised', materialized, 'shared Spaces')
        }
      } catch (cause) {
        console.warn('[sharing] Failed to materialise shared Spaces:', cause)
      }
    }

    /* Initialize contexts */
    await spacesStore.initializeSpaces()

    /*
     * A completed onboarding with no Space at all means this database has
     * nothing to show: storage was cleared, a sign-out left the anonymous tier
     * empty, or the account's Spaces could not be materialised. Offer the
     * onboarding again instead of an empty shell the user cannot leave.
     */
    if (!spacesStore.currentSpace) {
      appStore.startOnboarding()
    }

    /*
    if (!spacesStore.isInitialized) {
      console.log('Initializing')
      await appStore.startOnboarding()
    } */

    /* Initialize labels */
    if (!labelsStore.isLoaded) {
      await labelsStore.loadLabels()
    }
  }
})
