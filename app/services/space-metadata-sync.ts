import type { MinimindDB } from '../../types/database'
import {
  SharingError,
  getSpaceMetadataRecord,
  isMissingRpcError
} from './sharing'
import type { SharingSupabaseClient } from './sharing'
import {
  SPACE_READ_ONLY_PREFIX,
  SPACE_ROLE_PREFIX,
  loadSpaceMetaMarker,
  loadSpaceShare,
  saveSpaceMetaMarker
} from './space-sharing'
import {
  openSpaceMetadata,
  sealSpaceMetadata,
  unwrapSpaceDek
} from '../utils/sharing-crypto'

export type SpaceMetadataSyncContext = {
  client: SharingSupabaseClient
  database: MinimindDB
  wrappingKey: CryptoKey
  includeSpace?: (spaceId: string) => boolean
}

export type SpaceMetadataSyncResult = {
  pushed: number
  applied: number
  failed: string[]
}

/**
 * Keeps Space names and colours in step between owner devices and shared
 * members.
 *
 * The local `space_meta:<id>` marker records the last name/colour confirmed on
 * the server, so a local rename and a remote rename are distinguishable without
 * re-encrypting anything. If both sides changed since the marker, the newer
 * `updatedAt` wins; without a marker (first run after the upgrade) the server
 * timestamp breaks the tie, which pulls newer server metadata onto stale
 * devices instead of overwriting it with defaults.
 */
export async function syncSpaceMetadata(
  ctx: SpaceMetadataSyncContext
): Promise<SpaceMetadataSyncResult> {
  const result: SpaceMetadataSyncResult = {
    pushed: 0,
    applied: 0,
    failed: []
  }

  const spaces = await ctx.database.spaces.toArray()

  for (const space of spaces) {
    if (space.deletedAt !== null) continue
    if (ctx.includeSpace && !ctx.includeSpace(space.id)) continue
    const share = await loadSpaceShare(ctx.database, space.id)
    if (!share) continue

    let record
    try {
      record = await getSpaceMetadataRecord(ctx.client, space.id)
    } catch (cause) {
      if (cause instanceof SharingError && cause.code === 'space_not_found') {
        continue
      }
      console.warn('[sharing] Could not read Space metadata:', space.id, cause)
      result.failed.push(space.id)
      continue
    }

    // A rotation on another device changes the epoch and reseals the metadata
    // with the new DEK. The Space sync pass refreshes the local share first.
    if (record.dekEpoch !== share.dekEpoch) continue

    let dek: CryptoKey
    let serverMeta: { name: string; color: string }
    try {
      dek = await unwrapSpaceDek(share.wrappedDek, ctx.wrappingKey)
      serverMeta = await openSpaceMetadata(
        dek,
        record.encryptedMetadata,
        record.dekEpoch
      )
    } catch (cause) {
      console.warn('[sharing] Could not open Space metadata:', space.id, cause)
      result.failed.push(space.id)
      continue
    }

    const localMeta = { name: space.name, color: space.color }
    if (
      localMeta.name === serverMeta.name &&
      localMeta.color === serverMeta.color
    ) {
      await saveSpaceMetaMarker(ctx.database, space.id, localMeta)
      continue
    }

    const role = await ctx.database.preferences.get(
      `${SPACE_ROLE_PREFIX}${space.id}`
    )
    const readOnly = await ctx.database.preferences.get(
      `${SPACE_READ_ONLY_PREFIX}${space.id}`
    )
    const canEdit = role?.value !== 'member' && readOnly === undefined
    const marker = await loadSpaceMetaMarker(ctx.database, space.id)

    let shouldPush = false
    if (canEdit) {
      if (marker) {
        const localChanged =
          localMeta.name !== marker.name || localMeta.color !== marker.color
        const remoteChanged =
          serverMeta.name !== marker.name || serverMeta.color !== marker.color
        if (localChanged && !remoteChanged) {
          shouldPush = true
        } else if (localChanged && remoteChanged) {
          shouldPush = space.updatedAt > (record.updatedAt ?? 0)
        }
      } else {
        shouldPush = space.updatedAt > (record.updatedAt ?? 0)
      }
    }

    if (shouldPush) {
      try {
        const encryptedMetadata = await sealSpaceMetadata(
          dek,
          localMeta,
          record.dekEpoch
        )
        const { error } = await ctx.client.rpc('update_space_metadata', {
          p_space_id: space.id,
          p_encrypted_metadata: encryptedMetadata,
          p_dek_epoch: record.dekEpoch
        })
        if (error) throw new SharingError(error.message ?? 'metadata_failed')
        await saveSpaceMetaMarker(ctx.database, space.id, localMeta)
        result.pushed++
      } catch (cause) {
        if (!isMissingRpcError(cause)) {
          console.warn(
            '[sharing] Could not update Space metadata:',
            space.id,
            cause
          )
        }
        result.failed.push(space.id)
      }
      continue
    }

    await ctx.database.spaces.update(space.id, {
      name: serverMeta.name,
      color: serverMeta.color,
      updatedAt: record.updatedAt ?? Date.now()
    })
    await saveSpaceMetaMarker(ctx.database, space.id, serverMeta)
    result.applied++
  }

  return result
}
