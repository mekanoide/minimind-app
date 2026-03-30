import { arrayBufferToHex } from '~/utils/crypto'

/** localStorage key for the current session ID. */
const SESSION_ID_KEY = 'minimind_session_id'

/**
 * Represents a user session (device) as stored in the server.
 */
export interface UserSession {
  id: string
  device_name: string
  ua_hash: string
  last_active: string
  created_at: string
  revoked_at: string | null
  is_current: boolean
}

/**
 * Composable for managing user sessions (device tracking and revocation).
 *
 * On each login, a session record is created in the `user_sessions` table
 * with a device name and user-agent hash. Users can view active sessions
 * in settings and revoke any session except the current one.
 *
 * When a revoked device reconnects, the app detects the revocation and
 * signs out locally, cutting off sync access.
 */
export function useSessionManager() {
  const supabase = useSupabaseClient()

  /**
   * Registers the current device as an active session.
   * Called after successful authentication.
   *
   * @returns The session ID of the newly created session.
   */
  async function registerSession(): Promise<string> {
    const deviceName = getDeviceName()
    const uaHash = await hashUserAgent()

    const { data, error } = await supabase
      .from('user_sessions')
      .insert({
        device_name: deviceName,
        ua_hash: uaHash
      })
      .select('id')
      .single()

    if (error) throw new Error(`Failed to register session: ${error.message}`)

    const sessionId = data.id as string
    localStorage.setItem(SESSION_ID_KEY, sessionId)
    return sessionId
  }

  /**
   * Updates the `last_active` timestamp for the current session.
   * Call periodically or on significant user actions.
   */
  async function touchSession(): Promise<void> {
    const sessionId = getCurrentSessionId()
    if (!sessionId) return

    await supabase
      .from('user_sessions')
      .update({ last_active: new Date().toISOString() })
      .eq('id', sessionId)
  }

  /**
   * Retrieves all sessions for the current user.
   *
   * @returns Array of session records, sorted by last_active descending.
   */
  async function getSessions(): Promise<UserSession[]> {
    const { data, error } = await supabase
      .from('user_sessions')
      .select('*')
      .is('revoked_at', null)
      .order('last_active', { ascending: false })

    if (error) throw new Error(`Failed to fetch sessions: ${error.message}`)

    const currentId = getCurrentSessionId()

    return (data ?? []).map((session) => ({
      id: session.id as string,
      device_name: session.device_name as string,
      ua_hash: session.ua_hash as string,
      last_active: session.last_active as string,
      created_at: session.created_at as string,
      revoked_at: session.revoked_at as string | null,
      is_current: session.id === currentId
    }))
  }

  /**
   * Revokes a specific session via the `revoke_session` RPC.
   * Cannot revoke the current session (use signOut instead).
   *
   * @param sessionId - The ID of the session to revoke.
   */
  async function revokeSession(sessionId: string): Promise<void> {
    const currentId = getCurrentSessionId()
    if (sessionId === currentId) {
      throw new Error('cannot_revoke_current_session')
    }

    const { error } = await supabase.rpc('revoke_session', {
      session_id: sessionId
    })

    if (error) throw new Error(`Failed to revoke session: ${error.message}`)
  }

  /**
   * Checks if the current session has been revoked by another device.
   * If revoked, returns false — the caller should sign out.
   */
  async function checkSessionValidity(): Promise<boolean> {
    const sessionId = getCurrentSessionId()
    if (!sessionId) return true // No session ID means fresh login, skip check

    const { data, error } = await supabase
      .from('user_sessions')
      .select('revoked_at')
      .eq('id', sessionId)
      .maybeSingle()

    if (error) return true // Network error — assume valid, retry later

    // Session not found or revoked
    if (!data || data.revoked_at !== null) return false

    return true
  }

  /**
   * Gets the current session ID from localStorage.
   */
  function getCurrentSessionId(): string | null {
    return localStorage.getItem(SESSION_ID_KEY)
  }

  /**
   * Clears the session ID from localStorage (on sign out).
   */
  function clearSessionId(): void {
    localStorage.removeItem(SESSION_ID_KEY)
  }

  /**
   * Generates a human-readable device name from the user agent.
   * E.g., "Chrome on macOS", "Safari on iPhone", "Firefox on Linux".
   */
  function getDeviceName(): string {
    const ua = navigator.userAgent

    // Detect browser
    let browser = 'Unknown browser'
    if (ua.includes('Firefox')) browser = 'Firefox'
    else if (ua.includes('Edg/')) browser = 'Edge'
    else if (ua.includes('Chrome')) browser = 'Chrome'
    else if (ua.includes('Safari')) browser = 'Safari'

    // Detect OS
    let os = 'Unknown OS'
    if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS'
    else if (ua.includes('Android')) os = 'Android'
    else if (ua.includes('Mac OS')) os = 'macOS'
    else if (ua.includes('Windows')) os = 'Windows'
    else if (ua.includes('Linux')) os = 'Linux'
    else if (ua.includes('CrOS')) os = 'ChromeOS'

    return `${browser} on ${os}`
  }

  /**
   * Hashes the user-agent string with SHA-256 for privacy.
   * The hash allows detecting if the same browser/device re-registers
   * without storing the full user-agent.
   */
  async function hashUserAgent(): Promise<string> {
    const encoded = new TextEncoder().encode(navigator.userAgent)
    const hash = await crypto.subtle.digest('SHA-256', encoded)
    return arrayBufferToHex(hash)
  }

  return {
    registerSession,
    touchSession,
    getSessions,
    revokeSession,
    checkSessionValidity,
    getCurrentSessionId,
    clearSessionId
  }
}
