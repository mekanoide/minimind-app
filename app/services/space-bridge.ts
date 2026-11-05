import type { Context } from '../../types/content'
import type { MinimindDB } from '../../types/database'
import type { Space } from '../../types/v6'
import { contextToSpace, pickDefaultContext } from '../utils/migration'

export type BridgeResult = {
  created: number
  updated: number
}

/**
 * Transitional bridge from the v5 `contexts` table (which still carries sync)
 * to the v6 `spaces` table (which the UI will read). It creates the Space for
 * a Context that only exists in v5, and copies a newer Context over an older
 * Space. It never deletes a Space, and it never marks a deleted Context as a
 * new Space.
 */
export async function bridgeContextsToSpaces(
  database: MinimindDB,
  contexts: Context[]
): Promise<BridgeResult> {
  const spaces = await database.spaces.toArray()
  const byId = new Map(spaces.map((space) => [space.id, space]))

  let hasDefault = spaces.some((space) => space.isDefault && !space.deletedAt)
  const defaultContext = pickDefaultContext(contexts)
  let created = 0
  let updated = 0

  for (const context of contexts) {
    const existing = byId.get(context.id)

    if (!existing) {
      if (context.deletedAt !== null) continue
      const isDefault = !hasDefault && context.id === defaultContext?.id
      if (isDefault) hasDefault = true
      await database.spaces.put(contextToSpace(context, isDefault))
      created++
      continue
    }

    const changes: Partial<Space> = {}
    if (context.updatedAt > existing.updatedAt) {
      changes.name = context.name
      changes.color = context.color
      changes.position = context.position
      changes.syncedAt = context.syncedAt
      changes.updatedAt = context.updatedAt
    }
    if (context.deletedAt !== existing.deletedAt) {
      changes.deletedAt = context.deletedAt
      changes.updatedAt = Math.max(existing.updatedAt, context.updatedAt)
    }

    if (Object.keys(changes).length > 0) {
      await database.spaces.update(context.id, changes)
      updated++
    }
  }

  return { created, updated }
}
