/**
 * Shared-device logout policy (ticket 13): the account copy is deleted on
 * sign-out, so queued changes must be reconciled or explicitly discarded
 * first. Personal devices keep the account DB and need no guard.
 */
export function needsLogoutGuard(
  isSharedDevice: boolean,
  pendingChanges: number
): boolean {
  return isSharedDevice && pendingChanges > 0
}
