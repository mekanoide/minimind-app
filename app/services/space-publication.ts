import type { MinimindDB } from '../../types/database'
import {
  SharingError,
  getSpaceMetadataRecord,
  isMissingRpcError,
  setSpaceDeleted
} from './sharing'
import type { SharingSupabaseClient } from './sharing'
import { applySpaceTombstone } from './shared-spaces'
import {
  SPACE_ROLE_PREFIX,
  ensureSpacePublished,
  loadSpaceShare,
  loadSpaceSyncMarker,
  saveSpaceSyncMarker
} from './space-sharing'

/**
 * Ticket 08 phase 1 — publish every personal Space.
 *
 * A v6 account needs one server Space per local Space: its sealed metadata,
 * an epoch-1 DEK wrapped to the owner and the owner membership. Sharing is a
 * separate flag, so publication never exposes the Space to anyone else.
 *
 * The same pass shares the owner's tombstone: a Space deleted locally keeps its
 * row and reaches the server as `deleted_at`, so another device hides it too
 * and the retention job can purge both copies.
 *
 * Idempotent by construction: the local Space id is the server id, an existing
 * membership is detected before creating anything, and a retry after a partial
 * run recovers the local share record instead of publishing a duplicate.
 */

export type SpacePublicationContext = {
  client: SharingSupabaseClient
  database: MinimindDB
  userId: string
  wrappingKey: CryptoKey
  /** False for a Free Account: personal Spaces stay local and unpublished. */
  hasSyncAccess: boolean
}

export type SpacePublicationResult = {
  /** Spaces published by this pass. */
  published: number
  /** Spaces already on the server and in step. */
  existing: number
  /** Tombstones pushed (set or cleared) by this pass. */
  updated: number
  /** Spaces that failed; the next pass retries them. */
  failed: string[]
}

/** A member never writes the owner's tombstone: leaving is a membership action. */
async function isMemberSpace(
  database: MinimindDB,
  spaceId: string
): Promise<boolean> {
  const row = await database.preferences.get(`${SPACE_ROLE_PREFIX}${spaceId}`)
  return row?.value === 'member'
}

/**
 * Publishes every active local Space that is not on the server yet, and syncs
 * the tombstone of every published one. A new device has nothing to publish
 * (bootstrap materialises its Spaces first); a fresh local database publishes
 * its Default Space on the first pass.
 */
export async function publishLocalSpaces(
  ctx: SpacePublicationContext
): Promise<SpacePublicationResult> {
  const result: SpacePublicationResult = {
    published: 0,
    existing: 0,
    updated: 0,
    failed: []
  }

  if (!ctx.hasSyncAccess) return result

  // Deleted Spaces travel too: they are the tombstones the other devices need.
  const spaces = (await ctx.database.spaces.toArray()).sort(
    (a, b) => a.position - b.position
  )

  for (const space of spaces) {
    const local = await loadSpaceShare(ctx.database, space.id)

    if (!local) {
      // A Space that was never published has no server row to tombstone.
      if (space.deletedAt !== null) continue
      try {
        await ensureSpacePublished(
          {
            client: ctx.client,
            database: ctx.database,
            userId: ctx.userId,
            space: { id: space.id, name: space.name, color: space.color },
            wrappingKey: ctx.wrappingKey
          },
          { markShared: false }
        )
        result.published++
      } catch (cause) {
        console.warn('[migration] Could not publish Space', space.id, cause)
        result.failed.push(space.id)
      }
      continue
    }

    if (await isMemberSpace(ctx.database, space.id)) {
      // The owner's tombstone arrives through bootstrap; a member only leaves.
      result.existing++
      continue
    }

    const marker = await loadSpaceSyncMarker(ctx.database, space.id)
    if ((marker?.pushedDeletedAt ?? null) === space.deletedAt) {
      result.existing++
      continue
    }

    try {
      await setSpaceDeleted(ctx.client, space.id, space.deletedAt)
      await saveSpaceSyncMarker(ctx.database, space.id, {
        pushedDeletedAt: space.deletedAt
      })
      result.updated++
    } catch (cause) {
      // A backend without the tombstone migration cannot sync it yet; the next
      // pass retries once it is applied.
      if (!isMissingRpcError(cause)) {
        console.warn(
          '[migration] Could not sync the tombstone of',
          space.id,
          cause
        )
      }
      result.failed.push(space.id)
    }
  }

  return result
}

/**
 * Brings the owner's tombstones into the local rows, including the Spaces this
 * device already deleted. A Space the server no longer has is left to
 * `bootstrapSharedSpaces`, which turns the copy read-only when access is gone.
 */
export async function pullSpaceTombstones(ctx: {
  client: SharingSupabaseClient
  database: MinimindDB
  includeSpace?: (spaceId: string) => boolean
}): Promise<number> {
  let changed = 0

  for (const space of await ctx.database.spaces.toArray()) {
    if (ctx.includeSpace && !ctx.includeSpace(space.id)) continue
    if (!(await loadSpaceShare(ctx.database, space.id))) continue
    try {
      const record = await getSpaceMetadataRecord(ctx.client, space.id)
      if (await applySpaceTombstone(ctx.database, space.id, record.deletedAt)) {
        changed++
      }
    } catch (cause) {
      // The server purged the Space or no longer lets this device read it:
      // bootstrap owns that transition (read-only copy), not the tombstone pass.
      const gone =
        cause instanceof SharingError && cause.code === 'space_not_found'
      if (!gone) {
        console.warn('[sharing] Could not read the tombstone of', space.id, cause)
      }
    }
  }

  return changed
}

/** Every active Space that already has a local share record (published or shared). */
export async function publishedSpaceIds(database: MinimindDB): Promise<string[]> {
  const spaces = (await database.spaces.toArray()).filter(
    (space) => space.deletedAt === null
  )
  const published: string[] = []
  for (const space of spaces) {
    if (await loadSpaceShare(database, space.id)) published.push(space.id)
  }
  return published
}
