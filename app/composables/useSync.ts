// composables/useSync.ts
import { useDebounceFn, useIntervalFn } from '@vueuse/core'
import type { Note } from '../../types/content'
import type { Task } from '../../types/content'
import type { List } from '../../types/content'

export const useSync = () => {
  const user = useSupabaseUser()
  const client = useSupabaseClient()
  const db = useDB() // Tu instancia de Dexie

  const isSyncing = ref(false)
  const lastSyncTime = ref<Date | null>(null)
  const syncError = ref<string | null>(null)

  // Configuración del intervalo de sincronización
  const SYNC_INTERVAL = 30000 // 30 segundos

  /**
   * Sincroniza una tabla específica
   */
  async function syncTable<
    T extends { id: string; updatedAt: Date; userId?: string }
  >(
    tableName: 'notes' | 'tasks' | 'lists',
    localTable: any, // Tabla de Dexie
    supabaseTable: string
  ) {
    try {
      if (!user.value) return

      // 1. Obtener todos los datos locales del usuario
      const localData = (await localTable.toArray()) as T[]

      // 2. Obtener datos remotos desde la última sincronización o todos
      const { data: remoteData, error } = await client
        .from(supabaseTable)
        .select('*')
        .eq('user_id', user.value.id)

      if (error) throw error

      // 3. Crear mapas para comparación rápida
      const localMap = new Map(localData.map((item) => [item.id, item]))
      const remoteMap = new Map(
        (remoteData || []).map((item) => [item.id, item])
      )

      const toUpload: T[] = []
      const toDownload: T[] = []
      const toUpdate: T[] = []

      // 4. Comparar y determinar qué hacer con cada registro
      for (const [id, localItem] of localMap) {
        const remoteItem = remoteMap.get(id)

        if (!remoteItem) {
          // No existe en remoto, subir
          toUpload.push(localItem)
        } else {
          // Existe en ambos, comparar fechas
          const localDate = new Date(localItem.updatedAt).getTime()
          const remoteDate = new Date(remoteItem.updated_at).getTime()

          if (localDate > remoteDate) {
            // Local es más reciente, actualizar remoto
            toUpload.push(localItem)
          } else if (remoteDate > localDate) {
            // Remoto es más reciente, actualizar local
            toDownload.push(transformFromRemote(remoteItem))
          }
        }
      }

      // 5. Buscar elementos que solo existen en remoto
      for (const [id, remoteItem] of remoteMap) {
        if (!localMap.has(id)) {
          toDownload.push(transformFromRemote(remoteItem))
        }
      }

      // 6. Ejecutar operaciones de sincronización

      // Subir a Supabase
      if (toUpload.length > 0) {
        const dataToUpload = toUpload.map(transformToRemote)
        const { error: uploadError } = await client
          .from(supabaseTable)
          .upsert(dataToUpload, { onConflict: 'id' })

        if (uploadError) throw uploadError
      }

      // Descargar a IndexedDB
      if (toDownload.length > 0) {
        await localTable.bulkPut(toDownload)
      }

      console.log(`✅ Sincronizados ${tableName}:`, {
        subidos: toUpload.length,
        descargados: toDownload.length
      })
    } catch (error) {
      console.error(`Error sincronizando ${tableName}:`, error)
      throw error
    }
  }

  /**
   * Transforma datos locales al formato de Supabase
   */
  function transformToRemote(localItem: any) {
    return {
      id: localItem.id,
      user_id: user.value?.id,
      title: localItem.title,
      content: localItem.content,
      completed: localItem.completed,
      created_at: localItem.createdAt,
      updated_at: localItem.updatedAt
      // ... otros campos según tu esquema
    }
  }

  /**
   * Transforma datos de Supabase al formato local
   */
  function transformFromRemote(remoteItem: any) {
    return {
      id: remoteItem.id,
      userId: remoteItem.user_id,
      title: remoteItem.title,
      content: remoteItem.content,
      completed: remoteItem.completed,
      createdAt: new Date(remoteItem.created_at),
      updatedAt: new Date(remoteItem.updated_at)
      // ... otros campos según tu esquema
    }
  }

  /**
   * Sincroniza todas las tablas
   */
  const performSync = async () => {
    if (!user.value || isSyncing.value) return

    isSyncing.value = true
    syncError.value = null

    try {
      console.log('🔄 Iniciando sincronización...')

      // Sincronizar cada tabla
      await syncTable('notes', db.notes, 'notes')
      await syncTable('tasks', db.tasks, 'tasks')
      await syncTable('lists', db.lists, 'lists')

      lastSyncTime.value = new Date()
      console.log('✅ Sincronización completada')
    } catch (error: any) {
      syncError.value = error.message || 'Error en la sincronización'
      console.error('❌ Error en sincronización:', error)
    } finally {
      isSyncing.value = false
    }
  }

  // Debounced sync para evitar llamadas excesivas
  const debouncedSync = useDebounceFn(performSync, 2000)

  // Iniciar sincronización automática
  const { pause, resume, isActive } = useIntervalFn(
    () => {
      if (user.value) {
        debouncedSync()
      }
    },
    SYNC_INTERVAL,
    { immediate: false }
  )

  // Observar cambios en la sesión del usuario
  watch(
    user,
    (newUser) => {
      if (newUser) {
        console.log('👤 Usuario detectado, iniciando sincronización automática')
        resume()
        performSync() // Sincronizar inmediatamente
      } else {
        console.log('🚫 Sin usuario, pausando sincronización')
        pause()
      }
    },
    { immediate: true }
  )

  // Sincronizar cuando la ventana recupera el foco
  if (process.client) {
    window.addEventListener('focus', () => {
      if (user.value) {
        debouncedSync()
      }
    })
  }

  return {
    isSyncing: readonly(isSyncing),
    lastSyncTime: readonly(lastSyncTime),
    syncError: readonly(syncError),
    performSync,
    manualSync: performSync, // Alias para sincronización manual
    pauseSync: pause,
    resumeSync: resume,
    isSyncActive: isActive
  }
}
