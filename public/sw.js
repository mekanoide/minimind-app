const CACHE_NAME = 'minimind-sync-v1'
const SYNC_INTERVAL = 5 * 60 * 1000 // 5 minutes
const PENDING_OPERATIONS_KEY = 'pending-operations'

// Operation types
const OPERATION_TYPES = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete'
}

// Pending operations queue
let pendingOperations = []

// Load pending operations on startup
self.addEventListener('install', async (event) => {
  self.skipWaiting()
  const db = await openDB('minimind', 1)
  const storedOperations = await db.get('metadata', PENDING_OPERATIONS_KEY)
  pendingOperations = storedOperations || []
})

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim())
})

// Handle sync events
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-data') {
    event.waitUntil(syncData())
  }
})

// Function to save pending operations
async function savePendingOperations() {
  const db = await openDB('minimind', 1)
  await db.put('metadata', pendingOperations, PENDING_OPERATIONS_KEY)
}

// Function to add operation to queue
async function addPendingOperation(operation) {
  pendingOperations.push({
    ...operation,
    timestamp: Date.now()
  })
  await savePendingOperations()
}

// Main sync function
async function syncData() {
  try {
    const db = await openDB('minimind', 1)

    // Get all local data
    const [notes, tasks, links] = await Promise.all([
      db.getAll('notes'),
      db.getAll('tasks'),
      db.getAll('links')
    ])

    // Try to sync with server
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

    // Resolve conflicts
    if (conflicts && conflicts.length > 0) {
      await resolveConflicts(conflicts, db)
    }

    // Update local data
    await Promise.all([
      db.bulkPut('notes', data.notes),
      db.bulkPut('tasks', data.tasks),
      db.bulkPut('links', data.links)
    ])

    // Clear synced pending operations
    pendingOperations = pendingOperations.filter(op =>
      !data.syncedOperations.includes(op.id)
    )
    await savePendingOperations()

    // Notify clients
    const clients = await self.clients.matchAll()
    clients.forEach(client => {
      client.postMessage({
        type: 'data-synced',
        data,
        conflicts
      })
    })
  } catch (error) {
    console.error('Sync error:', error)
    // Retry later
    setTimeout(syncData, 30000)
  }
}

// Function to resolve conflicts
async function resolveConflicts(conflicts, db) {
  for (const conflict of conflicts) {
    // Simple strategy: use most recent version
    const localData = await db.get(conflict.type, conflict.id)
    if (localData && localData.updatedAt > conflict.remoteData.updatedAt) {
      // Keep local version
      await db.put(conflict.type, localData)
    } else {
      // Use remote version
      await db.put(conflict.type, conflict.remoteData)
    }
  }
}

// Periodic sync
setInterval(syncData, SYNC_INTERVAL)

// Handle client messages
self.addEventListener('message', (event) => {
  if (event.data.type === 'add-operation') {
    addPendingOperation(event.data.operation)
  }
}) 