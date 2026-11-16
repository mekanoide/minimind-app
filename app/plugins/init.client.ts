import { purgeAllObsoleteItems } from '../services/dbMaintenance'
import { activateAccountDatabase, carryOverLocalChanges } from '../services/db'
import { bootstrapSharedSpaces } from '../services/shared-spaces'
import type { SharingSupabaseClient } from '../services/sharing'
import { loadPassphraseKey } from '../utils/passphrase-cache'
import { useAppStore } from '../stores/app'
import { useContextsStore } from '../stores/contexts'
/* import { useLabelsStore } from '../stores/labels' */

export default defineNuxtPlugin({
  name: 'init',
  async setup() {
    const supabase = useSupabaseClient()
    const { data } = await supabase.auth.getSession()
    const userId = data.session?.user?.id

    // Account-scoped storage (ticket 13): restore the signed-in account's DB
    // before any store reads. Without a session the local-only DB is active.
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
    }

    const appStore = useAppStore()
    const contextsStore = useContextsStore()
    /* const labelsStore = useLabelsStore() */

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
    await contextsStore.initializeContexts()

    /*
    if (!contextsStore.isInitialized) {
      console.log('Initializing')
      await appStore.startOnboarding()
    } */

    /* Initialize labels */
    /*     if (!labelsStore.isLoaded) {
      await labelsStore.loadLabels()
    } */
  }
})
