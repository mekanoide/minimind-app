import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  pullSpaceLabels,
  pushSpaceLabels,
  syncSpaceLabels
} from '../../app/services/space-label-sync'
import type { SpaceLabelContext } from '../../app/services/space-label-sync'
import {
  activateAccountDatabase,
  getActiveDatabase,
  getLocalDatabase
} from '../../app/services/db'
import type { MinimindDB } from '../../types/database'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import {
  generateSpaceDek,
  openDocumentContent,
  openSpaceLabel,
  sealSpaceLabel
} from '../../app/utils/sharing-crypto'
import type { Label } from '../../types/v6'

const db = getLocalDatabase()
const SPACE_ID = 'space-1'
const LABEL_ID = '11111111-1111-4111-8111-111111111111'
const START = Date.parse('2026-11-13T09:00:00.000Z')
const DAY = 86_400_000

function makeLabel(overrides: Partial<Label> = {}): Label {
  return {
    id: LABEL_ID,
    spaceId: SPACE_ID,
    name: 'work',
    createdAt: START,
    updatedAt: START,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

async function context(): Promise<{
  ctx: SpaceLabelContext
  fake: FakeSharingSupabase
  dek: CryptoKey
}> {
  const fake = new FakeSharingSupabase()
  const dek = await generateSpaceDek()
  return {
    fake,
    dek,
    ctx: {
      client: fake,
      database: db,
      spaceId: SPACE_ID,
      keyring: new Map([[1, dek]]),
      epoch: 1
    }
  }
}

/** Writes the server row another member's device would have pushed. */
async function seedRemoteLabel(
  fake: FakeSharingSupabase,
  dek: CryptoKey,
  input: {
    id?: string
    name: string
    updatedAt: number
    epoch?: number
    deletedAt?: number | null
  }
): Promise<void> {
  const id = input.id ?? LABEL_ID
  const epoch = input.epoch ?? 1
  await fake.from('space_labels').upsert(
    {
      id,
      space_id: SPACE_ID,
      encrypted_data: await sealSpaceLabel(
        dek,
        { name: input.name },
        id,
        epoch
      ),
      dek_epoch: epoch,
      created_at: new Date(START).toISOString(),
      updated_at: new Date(input.updatedAt).toISOString(),
      deleted_at:
        input.deletedAt === undefined || input.deletedAt === null
          ? null
          : new Date(input.deletedAt).toISOString()
    },
    { onConflict: 'id' }
  )
}

beforeEach(async () => {
  await db.space_labels.clear()
  await db.space_labels.clear()
  await db.preferences.clear()
})

describe('pushSpaceLabels', () => {
  it('seals the name and stores it with the current epoch, then stops', async () => {
    const { ctx, fake, dek } = await context()
    await db.space_labels.put(makeLabel())

    expect(await pushSpaceLabels(ctx)).toBe(1)

    const row = [...fake.tables.get('space_labels')!.values()][0]!
    expect(row).toMatchObject({ id: LABEL_ID, space_id: SPACE_ID, dek_epoch: 1 })
    const payload = await openSpaceLabel<{ name: string }>(
      dek,
      row.encrypted_data as string,
      LABEL_ID,
      1
    )
    expect(payload).toEqual({ name: 'work' })

    // The marker means an unchanged label is not pushed twice.
    expect(await pushSpaceLabels(ctx)).toBe(0)
  })

  it('re-seals a label after a rotation even when it did not change', async () => {
    const { ctx, fake, dek } = await context()
    await db.space_labels.put(makeLabel())
    await pushSpaceLabels(ctx)

    // A rotation bumps the epoch; a member who joins afterwards must still be
    // able to read the label set.
    const rotated = await generateSpaceDek()
    const after = {
      ...ctx,
      epoch: 2,
      keyring: new Map([
        [1, dek],
        [2, rotated]
      ])
    }
    expect(await pushSpaceLabels(after)).toBe(1)

    const row = [...fake.tables.get('space_labels')!.values()][0]!
    expect(row.dek_epoch).toBe(2)
    expect(
      await openSpaceLabel<{ name: string }>(
        rotated,
        row.encrypted_data as string,
        LABEL_ID,
        2
      )
    ).toEqual({ name: 'work' })
    // And once re-sealed, it settles: no write amplification per pass.
    expect(await pushSpaceLabels(after)).toBe(0)
  })

  it('publishes a soft delete as a tombstone', async () => {
    const { ctx, fake } = await context()
    await db.space_labels.put(makeLabel({ deletedAt: START + DAY, updatedAt: START + DAY }))

    expect(await pushSpaceLabels(ctx)).toBe(1)

    const row = [...fake.tables.get('space_labels')!.values()][0]!
    expect(row.deleted_at).toBe(new Date(START + DAY).toISOString())
  })

  it('upserts all changed labels in one request and saves their markers together', async () => {
    const { ctx, fake } = await context()
    await db.space_labels.put(makeLabel())
    await db.space_labels.put(makeLabel({ id: 'label-2', name: 'home' }))

    expect(await pushSpaceLabels(ctx)).toBe(2)
    expect(fake.upsertCalls.filter((call) => call.table === 'space_labels')).toEqual([
      { table: 'space_labels', rows: 2 }
    ])
    expect(await db.preferences.get(`label_sync:${LABEL_ID}`)).toBeDefined()
    expect(await db.preferences.get('label_sync:label-2')).toBeDefined()
  })
})

describe('pullSpaceLabels', () => {
  it('materialises the v5 row the views read and the v6 row the store reads', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemoteLabel(fake, dek, { name: 'work', updatedAt: START })

    expect(await pullSpaceLabels(ctx)).toEqual({ applied: 1, skipped: 0 })

    const local = await db.space_labels.get(LABEL_ID)
    expect(local).toMatchObject({
      id: LABEL_ID,
      spaceId: SPACE_ID,
      name: 'work',
      deletedAt: null
    })
    const spaceLabel = await db.space_labels.get(LABEL_ID)
    expect(spaceLabel).toMatchObject({
      id: LABEL_ID,
      spaceId: SPACE_ID,
      name: 'work'
    })

    // What the server holds is recorded, so it is not echoed back.
    expect(await pushSpaceLabels(ctx)).toBe(0)
  })

  it('renames a label when the remote row is newer', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemoteLabel(fake, dek, { name: 'work', updatedAt: START })
    await pullSpaceLabels(ctx)

    await seedRemoteLabel(fake, dek, { name: 'job', updatedAt: START + DAY })
    expect(await pullSpaceLabels(ctx)).toEqual({ applied: 1, skipped: 0 })

    expect((await db.space_labels.get(LABEL_ID))?.name).toBe('job')
  })

  it('ignores a remote row older than the local one', async () => {
    const { ctx, fake, dek } = await context()
    await db.space_labels.put(makeLabel({ name: 'local', updatedAt: START + DAY }))
    await seedRemoteLabel(fake, dek, { name: 'stale', updatedAt: START })

    expect(await pullSpaceLabels(ctx)).toEqual({ applied: 0, skipped: 0 })
    expect((await db.space_labels.get(LABEL_ID))?.name).toBe('local')
  })

  it('skips content sealed with an epoch this device holds no key for', async () => {
    const { ctx, fake } = await context()
    const otherDek = await generateSpaceDek()
    await seedRemoteLabel(fake, otherDek, {
      name: 'work',
      updatedAt: START,
      epoch: 2
    })

    expect(await pullSpaceLabels(ctx)).toEqual({ applied: 0, skipped: 1 })
    expect(await db.space_labels.get(LABEL_ID)).toBeUndefined()
  })

  it('skips a payload it cannot authenticate instead of writing a guess', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemoteLabel(fake, dek, { name: 'work', updatedAt: START })
    // Same DEK, wrong id: the AAD no longer matches the row.
    const row = [...fake.tables.get('space_labels')!.values()][0]!
    row.id = '22222222-2222-4222-8222-222222222222'

    expect(await pullSpaceLabels(ctx)).toEqual({ applied: 0, skipped: 1 })
    expect(await db.space_labels.count()).toBe(0)
  })
})

describe('syncSpaceLabels', () => {
  it('applies remote labels before publishing local ones', async () => {
    const { ctx, fake, dek } = await context()
    await db.space_labels.put(
      makeLabel({ id: '33333333-3333-4333-8333-333333333333', name: 'home' })
    )
    await seedRemoteLabel(fake, dek, { name: 'work', updatedAt: START })

    expect(await syncSpaceLabels(ctx)).toEqual({
      pushed: 1,
      applied: 1,
      skipped: 0
    })
    const names = [...fake.tables.get('space_labels')!.values()]
      .map((row) => row.id)
      .sort()
    expect(names).toHaveLength(2)
  })
})

describe('label sealing', () => {
  it('cannot be opened as document content: the AAD domain differs', async () => {
    const { dek } = await context()
    const sealed = await sealSpaceLabel(dek, { name: 'work' }, LABEL_ID, 1)

    await expect(
      openDocumentContent(dek, sealed, LABEL_ID, 1)
    ).rejects.toThrow()
  })
})

describe('two accounts', () => {
  it('the other account resolves the label its collaborator created', async () => {
    await activateAccountDatabase('label-smoke-a')
    const accountA = getActiveDatabase()
    await activateAccountDatabase('label-smoke-b')
    const accountB = getActiveDatabase()
    await accountA.space_labels.clear()
    await accountA.space_labels.clear()
    await accountA.preferences.clear()
    await accountB.space_labels.clear()
    await accountB.space_labels.clear()
    await accountB.preferences.clear()

    const fake = new FakeSharingSupabase()
    const dek = await generateSpaceDek()
    const keyring = new Map([[1, dek]])
    const ctx = (database: MinimindDB): SpaceLabelContext => ({
      client: fake,
      database,
      spaceId: SPACE_ID,
      keyring,
      epoch: 1
    })

    // A creates the label; B has never seen it.
    await accountA.space_labels.put(makeLabel())
    expect(await syncSpaceLabels(ctx(accountA))).toMatchObject({ pushed: 1 })

    // B pulls: the name arrives under the same id, so the Document metadata
    // that references it renders instead of an empty chip.
    expect(await syncSpaceLabels(ctx(accountB))).toMatchObject({ applied: 1 })
    expect((await accountB.space_labels.get(LABEL_ID))?.name).toBe('work')
    expect((await accountB.space_labels.get(LABEL_ID))?.spaceId).toBe(SPACE_ID)

    // B has nothing new to publish: no echo, no duplicate.
    expect(await pushSpaceLabels(ctx(accountB))).toBe(0)

    // B renames it and A follows, which is what "the name travels" means.
    await accountB.space_labels.put(
      makeLabel({ name: 'job', updatedAt: START + DAY })
    )
    await syncSpaceLabels(ctx(accountB))
    await syncSpaceLabels(ctx(accountA))
    expect((await accountA.space_labels.get(LABEL_ID))?.name).toBe('job')
  })
})
