import type Dexie from 'dexie'
import { db } from '../services/db'

export function useDatabase() {
  async function clearLocalDatabase(): Promise<void> {
    await Promise.all(
      db.tables.map((table: Dexie.Table) => table.clear())
    )
    window.location.reload()
  }

  async function getPreference(key: string): Promise<string | null> {
    const preference = await db.preferences.get(key)
    return preference?.value ?? null
  }

  async function setPreference(key: string, value: string): Promise<void> {
    await db.preferences.put({ key, value }, key)
  }

  return {
    db,
    clearLocalDatabase,
    getPreference,
    setPreference
  }
}
