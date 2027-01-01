import type { Space } from '../../types/v6'
import type { SharingRole } from '../../types/sharing'
import { db } from '../services/db'
import { dbLiveQuery } from '../services/dbLiveQuery'
import { SPACE_COLOR_NAMES } from '../constants/colors'
import { MAX_SPACES } from '../constants/spaces'
import {
  clearSpaceSharingState,
  loadSharingPreferences
} from '../services/space-sharing'
import { SharedSpaceMoveError } from '../utils/errors'
import { tryCatch } from '../utils/result'

/** Kept from v5 so an existing device does not lose its Active Space. */
const LAST_SELECTED_SPACE_KEY = 'lastSelectedContext'

/** How the local Space relates to its server copy. */
export type SpaceKind = 'owner' | 'member' | 'read_only'

export const useSpacesStore = defineStore('spaces', () => {
  const database = db

  const spaces = ref<Space[]>([])
  const currentSpace = ref<Space>()
  const isInitialized = ref<boolean>(false)
  const isSwitchingSpaces = ref<boolean>(false)
  const pendingMove = ref<{ ids: string[] } | null>(null)

  const spaceObservable = dbLiveQuery(async () =>
    (await database.spaces.toArray())
      .filter((space) => space.deletedAt === null)
      .sort((a, b) => a.position - b.position)
  )

  spaceObservable.subscribe((rows) => {
    spaces.value = rows
  })

  // Sharing state is written by the services (join, bootstrap, leave) into
  // `preferences`; the navigation reads it from here so a Space can be
  // labelled and write-guarded without opening the ShareDialog. The query only
  // observes the two sharing key ranges, not sync markers.
  const spaceRoles = ref<Record<string, SharingRole>>({})
  const readOnlySpaceIds = ref<Set<string>>(new Set())

  const sharingObservable = dbLiveQuery(() =>
    loadSharingPreferences(database)
  )

  sharingObservable.subscribe(({ roles, readOnly }) => {
    spaceRoles.value = roles
    readOnlySpaceIds.value = readOnly
  })

  function spaceKind(spaceId: string): SpaceKind {
    if (readOnlySpaceIds.value.has(spaceId)) return 'read_only'
    return spaceRoles.value[spaceId] === 'member' ? 'member' : 'owner'
  }

  /** True when this device holds a sharing marker for the Space. */
  function isSpaceShared(spaceId: string): boolean {
    return (
      spaceRoles.value[spaceId] !== undefined ||
      readOnlySpaceIds.value.has(spaceId)
    )
  }

  /**
   * Content may only move between personal Spaces: a shared Space's content is
   * a document in its server copy, and the sync cannot recreate it elsewhere.
   */
  function canMoveContentToSpace(targetId: string): boolean {
    const source = currentSpace.value?.id
    return (
      !isSpaceShared(targetId) &&
      (source === undefined || !isSpaceShared(source))
    )
  }

  const isCurrentSpaceReadOnly = computed(
    () =>
      currentSpace.value !== undefined &&
      readOnlySpaceIds.value.has(currentSpace.value.id)
  )

  // Pending join requests per Space, filled by `useSharingRealtime`: the badge
  // is live, so the selector never needs to open the dialog to show it.
  const pendingRequestCounts = ref<Record<string, number>>({})

  function setPendingRequestCounts(counts: Record<string, number>) {
    pendingRequestCounts.value = counts
  }

  function pendingRequestsFor(spaceId: string): number {
    return pendingRequestCounts.value[spaceId] ?? 0
  }

  // Member counts per shared Space, filled by the sharing sync pass.
  const memberCounts = ref<Record<string, number>>({})

  function setMemberCounts(counts: Record<string, number>) {
    memberCounts.value = { ...counts }
  }

  function setMemberCount(spaceId: string, count: number) {
    if (count < 1) {
      const { [spaceId]: _removed, ...rest } = memberCounts.value
      memberCounts.value = rest
      return
    }
    memberCounts.value = { ...memberCounts.value, [spaceId]: count }
  }

  function memberCountFor(spaceId: string): number | null {
    if (!isSpaceShared(spaceId)) return null
    return memberCounts.value[spaceId] ?? null
  }

  const availableColors = computed(() => {
    const usedColors = new Set(spaces.value.map((space) => space.color))
    return SPACE_COLOR_NAMES.filter((colorName) => !usedColors.has(colorName))
  })

  function openSpaceSwitcher() {
    isSwitchingSpaces.value = true
  }

  function openSpaceSwitcherForMove(ids: string[]) {
    pendingMove.value = { ids }
    isSwitchingSpaces.value = true
  }

  /**
   * Moves Documents to another personal Space. Documents are the single content
   * entity, so there is no per-type move any more.
   */
  async function moveDocumentsToSpace(ids: string[], target: Space) {
    if (!canMoveContentToSpace(target.id)) throw new SharedSpaceMoveError()
    if (ids.length === 0) return

    const now = Date.now()
    await database.documents
      .where('id')
      .anyOf(ids)
      .modify({ spaceId: target.id, updatedAt: now })
  }

  function clearPendingMove() {
    pendingMove.value = null
    isSwitchingSpaces.value = false
  }

  function getNextAvailableColor(): string {
    return availableColors.value[0] ?? SPACE_COLOR_NAMES[0]
  }

  /**
   * Loads the Spaces and selects the last used one, the Default Space, or the
   * first one. The stored id may belong to another account (the key is shared
   * by every database in the browser), so a miss must fall back instead of
   * leaving the shell without an Active Space. The onboarding creates the first
   * Space when there is none.
   */
  async function initializeSpaces(): Promise<void> {
    const activeSpaces = (await database.spaces.toArray())
      .filter((space) => space.deletedAt === null)
      .sort((a, b) => a.position - b.position)
    spaces.value = activeSpaces

    if (spaces.value.length > 0) {
      const lastSpaceId = localStorage.getItem(LAST_SELECTED_SPACE_KEY)
      const selected =
        spaces.value.find((space) => space.id === lastSpaceId) ??
        spaces.value.find((space) => space.isDefault) ??
        spaces.value[0]
      if (selected) await setCurrentSpace(selected)
    } else {
      currentSpace.value = undefined
    }

    isInitialized.value = true
  }

  function getNextAvailablePosition(): number {
    return spaces.value.length
  }

  /**
   * Guarantees the active database has a Space to show. A signed-in account
   * whose server copy has no Spaces (a brand-new account, or one that never
   * synced) would otherwise land on the welcome screen after every login.
   */
  async function ensureDefaultSpace(name: string): Promise<Space | null> {
    const active = (await database.spaces.toArray()).filter(
      (space) => space.deletedAt === null
    )
    if (active.length === 0) {
      const created = await addNewSpace(name)
      if (!created) return null
    }
    await initializeSpaces()
    return currentSpace.value ?? null
  }

  /** Whether the scope has at least one active Space. */
  async function checkIfTheresSpaces(): Promise<boolean> {
    return (await database.spaces.toArray()).some(
      (space) => space.deletedAt === null
    )
  }

  /**
   * Creates a Space with the chosen colour, or the next free one when the
   * caller has no preference. The first one becomes the Default Space.
   */
  async function addNewSpace(name: string, color?: string): Promise<Space | null> {
    if (spaces.value.length >= MAX_SPACES) {
      console.warn('Max number of Spaces reached')
      return null
    }

    const chosenColor =
      color !== undefined && SPACE_COLOR_NAMES.includes(color)
        ? color
        : getNextAvailableColor()

    const now = Date.now()
    const space: Space = {
      id: crypto.randomUUID(),
      name,
      color: chosenColor,
      isDefault: spaces.value.length === 0,
      position: getNextAvailablePosition(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncedAt: null
    }

    const result = await tryCatch(() => database.spaces.add(space))
    if (!result.ok) {
      console.error('Failed to add Space:', result.error)
      return null
    }
    return space
  }

  /**
   * Updates a Space. A member, and any Space whose access is gone, cannot
   * rename or recolour: the metadata is sealed on the server with the Space key.
   */
  async function updateSpace(updates: Partial<Space> & { id: string }) {
    if (!updates.id) return
    const id = updates.id
    const now = Date.now()

    const changed: Partial<Space> = { updatedAt: now }
    if (updates.name !== undefined && spaceKind(id) === 'owner') {
      changed.name = updates.name.slice(0, 32)
    }
    if (updates.color !== undefined && spaceKind(id) === 'owner') {
      changed.color = updates.color
    }
    if (updates.position !== undefined) changed.position = updates.position
    if (updates.deletedAt !== undefined) changed.deletedAt = updates.deletedAt

    const result = await tryCatch(() => database.spaces.update(id, changed))
    if (!result.ok) {
      console.error('Failed to update Space:', result.error)
      return
    }

    const index = spaces.value.findIndex((space) => space.id === id)
    if (index !== -1 && spaces.value[index] !== undefined) {
      spaces.value[index] = { ...spaces.value[index], ...changed }
    }
    if (currentSpace.value?.id === id) {
      currentSpace.value = { ...currentSpace.value, ...changed }
    }
  }

  /**
   * Soft-deletes a Space and its Documents/Labels. The only Space of a scope
   * stays.
   */
  async function removeSpace(id: string) {
    if (spaces.value.length === 1) return

    const now = Date.now()
    await database.documents
      .where('spaceId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })
    await database.space_labels
      .where('spaceId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })

    await updateSpace({ id, deletedAt: now })

    if (currentSpace.value?.id === id) {
      const activeSpaces = spaces.value.filter(
        (space) => space.deletedAt === null && space.id !== id
      )
      if (activeSpaces[0]) await setCurrentSpace(activeSpaces[0])
    }
  }

  async function restoreSpace(id: string) {
    await updateSpace({ id, deletedAt: null })
  }

  /**
   * Deletes a read-only local copy: the Space and its content go, and the
   * sharing markers are dropped so it is never fetched again.
   */
  async function deleteLocalCopy(id: string) {
    if (spaces.value.length === 1) return
    await removeSpace(id)
    await clearSpaceSharingState(database, id)
  }

  async function setCurrentSpace(space: Space) {
    currentSpace.value = space
    localStorage.setItem(LAST_SELECTED_SPACE_KEY, space.id)
  }

  async function updateSpaceOrder(items: Space[]) {
    const updatedAt = Date.now()
    const result = await tryCatch(() =>
      database.spaces.bulkUpdate(
        items.map((space, index) => ({
          key: space.id,
          changes: { position: index, updatedAt }
        }))
      )
    )
    if (!result.ok) {
      console.error('Failed to update Space order:', result.error)
    }
  }

  return {
    spaces,
    currentSpace,
    availableColors,
    isInitialized,
    isSwitchingSpaces,
    pendingMove,
    spaceRoles,
    readOnlySpaceIds,
    isCurrentSpaceReadOnly,
    spaceKind,
    isSpaceShared,
    canMoveContentToSpace,
    pendingRequestCounts,
    setPendingRequestCounts,
    pendingRequestsFor,
    memberCounts,
    setMemberCounts,
    setMemberCount,
    memberCountFor,
    initializeSpaces,
    openSpaceSwitcher,
    openSpaceSwitcherForMove,
    moveDocumentsToSpace,
    clearPendingMove,
    checkIfTheresSpaces,
    getNextAvailableColor,
    addNewSpace,
    ensureDefaultSpace,
    updateSpace,
    removeSpace,
    deleteLocalCopy,
    restoreSpace,
    setCurrentSpace,
    updateSpaceOrder
  }
})
