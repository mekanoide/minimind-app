const CACHE_NAME = 'minimind-sync-v1'
const SYNC_INTERVAL = 5 * 60 * 1000 // 5 minutos
const PENDING_OPERATIONS_KEY = 'pending-operations'

// Tipos de operaciones
const OPERATION_TYPES = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete'
}

// Cola de operaciones pendientes
let pendingOperations = []

// Cargar operaciones pendientes al iniciar
self.addEventListener('install', async (event) => {
  self.skipWaiting()
  const db = await openDB('minimind', 1)
  const storedOperations = await db.get('metadata', PENDING_OPERATIONS_KEY)
  pendingOperations = storedOperations || []
})

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim())
})

// Manejar eventos de sincronización
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-data') {
    event.waitUntil(syncData())
  }
})

// Función para guardar operaciones pendientes
async function savePendingOperations() {
  const db = await openDB('minimind', 1)
  await db.put('metadata', pendingOperations, PENDING_OPERATIONS_KEY)
}

// Función para añadir operación a la cola
async function addPendingOperation(operation) {
  pendingOperations.push({
    ...operation,
    timestamp: Date.now()
  })
  await savePendingOperations()
}

// Función principal de sincronización
async function syncData() {
  try {
    const db = await openDB('minimind', 1)

    // Obtener todos los datos locales
    const [notes, tasks, links] = await Promise.all([
      db.getAll('notes'),
      db.getAll('tasks'),
      db.getAll('links')
    ])

    // Intentar sincronizar con el servidor
    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        notes,
        tasks,
        links,
        pendingOperations
      })
    })

    if (!response.ok) throw new Error('Sync failed')

    const { data, conflicts } = await response.json()

    // Resolver conflictos
    if (conflicts && conflicts.length > 0) {
      await resolveConflicts(conflicts, db)
    }

    // Actualizar datos locales
    await Promise.all([
      db.bulkPut('notes', data.notes),
      db.bulkPut('tasks', data.tasks),
      db.bulkPut('links', data.links)
    ])

    // Limpiar operaciones pendientes sincronizadas
    pendingOperations = pendingOperations.filter(op =>
      !data.syncedOperations.includes(op.id)
    )
    await savePendingOperations()

    // Notificar a los clientes
    const clients = await self.clients.matchAll()
    clients.forEach(client => {
      client.postMessage({
        type: 'data-synced',
        data,
        conflicts
      })
    })
  } catch (error) {
    console.error('Error en la sincronización:', error)
    // Reintentar más tarde
    setTimeout(syncData, 30000)
  }
}

// Función para resolver conflictos
async function resolveConflicts(conflicts, db) {
  for (const conflict of conflicts) {
    // Estrategia simple: usar la versión más reciente
    const localData = await db.get(conflict.type, conflict.id)
    if (localData && localData.updatedAt > conflict.remoteData.updatedAt) {
      // Mantener la versión local
      await db.put(conflict.type, localData)
    } else {
      // Usar la versión remota
      await db.put(conflict.type, conflict.remoteData)
    }
  }
}

// Sincronización periódica
setInterval(syncData, SYNC_INTERVAL)

// Manejar mensajes del cliente
self.addEventListener('message', (event) => {
  if (event.data.type === 'add-operation') {
    addPendingOperation(event.data.operation)
  }
}) 