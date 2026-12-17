import type { MinimindDB } from '../../types/database'
import type { Label as V6Label } from '../../types/v6'
import { fetchAllRows } from './sharing'
import type { SharingSupabaseClient } from './sharing'
import { openSpaceLabel, sealSpaceLabel } from '../utils/sharing-crypto'
import { isoToMs, msToIso } from './space-content-sync'

/**
 * Labels are graph metadata, not content (ADR-0003), so they travel on their
 * own sealed channel instead of as Documents. A Document's metadata carries
 * label ids; those ids are uuids generated on the author's device, so without
 * this pass every shared row renders as an empty chip on the other account
 * (risk 4 in `mgmt/minimind/scratch/sharing-collaboration/map.md`).
 *
 * Labels live in `space_labels`, the Space-scoped table the UI reads. The
 * frozen v5 `labels` table is the rollback copy and is no longer written.
 *
 * Conflict rule: last writer wins on the wall-clock timestamp, the same rule
 * the content pass uses until the CRDT covers a body. A rename therefore
 * travels as a newer `updatedAt`, and a removal as a soft-deleted row: hard
 * deletes cannot spread.
 */

export const LABEL_SYNC_PREFIX = 'label_sync:'

/** What this device last pushed for one label. */
type LabelMarker = { pushedAt: number; epoch: number }

export type SpaceLabelContext = {
  client: SharingSupabaseClient
  database: MinimindDB
  spaceId: string
  /** epoch -> DEK, every epoch this device can read (after rotations too). */
  keyring: Map<number, CryptoKey>
  /** The Space's current epoch, the only one the server accepts for writes. */
  epoch: number
}

export type SpaceLabelResult = {
  pushed: number
  applied: number
  /** Remote labels sealed with an epoch this device holds no key for. */
  skipped: number
}

/** Sealed, non-identifying fields of a label. */
type SealedLabelPayload = { name: string }

type RemoteLabel = {
  id: string
  encrypted_data: string
  dek_epoch: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

/** Labels of the Space, softly deleted included: a removal has to spread. */
async function localLabels(
  database: MinimindDB,
  spaceId: string
): Promise<V6Label[]> {
  return database.space_labels.where('spaceId').equals(spaceId).toArray()
}

async function loadMarker(
  database: MinimindDB,
  labelId: string
): Promise<LabelMarker | null> {
  const row = await database.preferences.get(`${LABEL_SYNC_PREFIX}${labelId}`)
  if (!row) return null
  try {
    return JSON.parse(row.value) as LabelMarker
  } catch {
    return null
  }
}

async function saveMarker(
  database: MinimindDB,
  labelId: string,
  marker: LabelMarker
): Promise<void> {
  const key = `${LABEL_SYNC_PREFIX}${labelId}`
  await database.preferences.put({ key, value: JSON.stringify(marker) }, key)
}

/**
 * Labels this device has not pushed yet: no marker, or an edit/delete newer
 * than the last pushed timestamp. Rotation reseals are not counted here.
 */
export async function countPendingLabels(
  database: MinimindDB,
  spaceId?: string
): Promise<number> {
  const labels = spaceId
    ? await localLabels(database, spaceId)
    : await database.space_labels.toArray()
  let pending = 0
  for (const label of labels) {
    const marker = await loadMarker(database, label.id)
    if (marker === null || label.updatedAt > marker.pushedAt) pending++
  }
  return pending
}

/**
 * Publishes every local label of the Space whose row changed since the last
 * successful push, tombstone included.
 */
export async function pushSpaceLabels(
  ctx: SpaceLabelContext
): Promise<number> {
  const dek = ctx.keyring.get(ctx.epoch)
  if (!dek) throw new Error('missing_space_key')

  const rows: Array<Record<string, unknown>> = []
  const markers: Array<{ key: string; value: string }> = []
  for (const label of await localLabels(ctx.database, ctx.spaceId)) {
    const marker = await loadMarker(ctx.database, label.id)
    // Re-seal after a rotation even when the label did not change: labels are
    // tiny, and a label left under an old epoch is invisible to a member who
    // joined after the rotation (ADR-0012 lets documents wait for compaction;
    // a label set has no reason to).
    const unchanged =
      marker !== null &&
      marker.epoch === ctx.epoch &&
      label.updatedAt <= marker.pushedAt
    if (unchanged) continue

    const encrypted = await sealSpaceLabel(
      dek,
      { name: label.name } satisfies SealedLabelPayload,
      label.id,
      ctx.epoch
    )
    rows.push({
      id: label.id,
      space_id: ctx.spaceId,
      encrypted_data: encrypted,
      dek_epoch: ctx.epoch,
      created_at: msToIso(label.createdAt),
      updated_at: msToIso(label.updatedAt),
      deleted_at: label.deletedAt === null ? null : msToIso(label.deletedAt)
    })
    const key = `${LABEL_SYNC_PREFIX}${label.id}`
    markers.push({
      key,
      value: JSON.stringify({
        pushedAt: label.updatedAt,
        epoch: ctx.epoch
      } satisfies LabelMarker)
    })
  }

  if (rows.length === 0) return 0
  const write = await ctx.client
    .from('space_labels')
    .upsert(rows, { onConflict: 'id' })
  if (write.error) throw new Error(write.error.message ?? 'label_upsert')
  await ctx.database.preferences.bulkPut(markers)
  return rows.length
}

/**
 * Applies the Space's remote labels to `space_labels`, keyed by the author's
 * id. Rows sealed with an epoch this device cannot open are counted and
 * skipped, never guessed (ADR-0012).
 */
export async function pullSpaceLabels(
  ctx: SpaceLabelContext
): Promise<{ applied: number; skipped: number }> {
  const remote = await fetchAllRows<RemoteLabel>(
    () =>
      ctx.client
        .from('space_labels')
        .select(
          'id, encrypted_data, dek_epoch, created_at, updated_at, deleted_at'
        )
        .eq('space_id', ctx.spaceId)
        .order('id'),
    'label_read'
  )
  let applied = 0
  let skipped = 0

  for (const row of remote) {
    const local = await ctx.database.space_labels.get(row.id)
    const remoteUpdatedAt = isoToMs(row.updated_at)
    if (local && local.updatedAt >= remoteUpdatedAt) continue

    const dek = ctx.keyring.get(row.dek_epoch)
    if (!dek) {
      skipped += 1
      continue
    }

    let payload: SealedLabelPayload
    try {
      payload = await openSpaceLabel<SealedLabelPayload>(
        dek,
        row.encrypted_data,
        row.id,
        row.dek_epoch
      )
    } catch {
      // A row this device cannot authenticate is not a row it may apply.
      skipped += 1
      continue
    }

    const createdAt = isoToMs(row.created_at) || remoteUpdatedAt
    const deletedAt = row.deleted_at === null ? null : isoToMs(row.deleted_at)

    const spaceLabel: V6Label = {
      id: row.id,
      spaceId: ctx.spaceId,
      name: payload.name,
      createdAt: local?.createdAt ?? createdAt,
      updatedAt: remoteUpdatedAt,
      deletedAt,
      syncedAt: remoteUpdatedAt
    }

    await ctx.database.transaction(
      'rw',
      [ctx.database.space_labels, ctx.database.preferences],
      async () => {
        await ctx.database.space_labels.put(spaceLabel)
        // Record what the server holds so the next pass does not echo it back.
        await saveMarker(ctx.database, row.id, {
          pushedAt: remoteUpdatedAt,
          epoch: row.dek_epoch
        })
      }
    )
    applied += 1
  }

  return { applied, skipped }
}

/** One pass of the label channel: remote first, then local. */
export async function syncSpaceLabels(
  ctx: SpaceLabelContext
): Promise<SpaceLabelResult> {
  const pulled = await pullSpaceLabels(ctx)
  const pushed = await pushSpaceLabels(ctx)
  return { pushed, applied: pulled.applied, skipped: pulled.skipped }
}
