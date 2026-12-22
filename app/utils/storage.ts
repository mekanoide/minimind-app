/**
 * Whether this browser lets the app keep the session and database between page
 * loads. Private windows and browsers that block cookies/site data either throw
 * on localStorage or drop what is written when the page reloads, which turns a
 * successful sign-in into a bounce back to the welcome screen.
 */
export function canUsePersistentStorage(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const probe = '__minimind_storage_probe__'
    window.localStorage.setItem(probe, '1')
    const readable = window.localStorage.getItem(probe) === '1'
    window.localStorage.removeItem(probe)
    return readable && typeof window.indexedDB !== 'undefined'
  } catch {
    return false
  }
}
