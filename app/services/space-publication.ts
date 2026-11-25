import type { MinimindDB } from '../../types/database'
import type { SharingSupabaseClient } from './sharing'
import {
  ensureSpacePublished,
  loadSpaceShare
} from './space-sharing'

/**
 * Ticket 08 phase 1 — publish every personal Space.
 *
 * A v6 account needs one server Space per local Space: its sealed metadata,
 * an epoch-1 DEK wrapped to the owner and the owner membership. Sharing is a
 * separate flag, so publication never exposes the Space to anyone else.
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
}

export type SpacePublicationResult = {
  /** Spaces published by this pass. */
  published: number
  /** Spaces that were already published on the server. */
  existing: number
  /** Spaces that failed; the next pass retries them. */
  failed: string[]
}

/**
 * Publishes every active local Space that is not on the server yet. A new
 * device has nothing to publish (bootstrap materialises its Spaces first);
 * a fresh local database publishes its Default Space on the first pass.
 */
export async function publishLocalSpaces(
  ctx: SpacePublicationContext
): Promise<SpacePublicationResult> {
  const result: SpacePublicationResult = {
    published: 0,
    existing: 0,
    failed: []
  }

  const spaces = (await ctx.database.spaces.toArray())
    .filter((space) => space.deletedAt === null)
    .sort((a, b) => a.position - b.position)

  for (const space of spaces) {
    const local = await loadSpaceShare(ctx.database, space.id)
    if (local) {
      result.existing++
      continue
    }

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
  }

  return result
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
