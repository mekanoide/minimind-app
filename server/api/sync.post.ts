import { serverSupabaseClient } from '#supabase/server'
import type { Note } from '@@/types/content'
import type { Task } from '@@/types/content'

interface SyncOperation {
  id: string
  type: 'create' | 'update' | 'delete'
  data: {
    type: 'notes' | 'tasks' | 'links'
    id?: string
    updatedAt?: string
  }
}

export default defineEventHandler(async (event) => {
  const supabase = await serverSupabaseClient(event)
  const body = await readBody(event)

  const { notes, tasks, links, pendingOperations } = body

  try {
    // Obtener el usuario actual
    const {
      data: { user }
    } = await supabase.auth.getUser()
    if (!user) {
      throw createError({
        statusCode: 401,
        message: 'No autorizado'
      })
    }

    // Sincronizar notas
    const { data: syncedNotes, error: notesError } = await supabase
      .from('notes')
      .upsert(
        notes.map((note: Note) => ({
          ...note,
          user_id: user.id,
          updated_at: Date.now().toISOString()
        }))
      )
      .select()

    if (notesError) throw notesError

    // Sincronizar tareas
    const { data: syncedTasks, error: tasksError } = await supabase
      .from('tasks')
      .upsert(
        tasks.map((task: Task) => ({
          ...task,
          user_id: user.id,
          updated_at: Date.now().toISOString()
        }))
      )
      .select()

    if (tasksError) throw tasksError

    // Sincronizar marcadores
    const { data: syncedlinks, error: linksError } = await supabase
      .from('links')
      .upsert(
        links.map((bookmark: Bookmark) => ({
          ...bookmark,
          user_id: user.id,
          updated_at: Date.now().toISOString()
        }))
      )
      .select()

    if (linksError) throw linksError

    // Procesar operaciones pendientes
    const processedOperations: string[] = []
    const conflicts = []

    for (const operation of pendingOperations as SyncOperation[]) {
      try {
        switch (operation.type) {
          case 'create':
          case 'update':
            const { data: existingData } = await supabase
              .from(operation.data.type)
              .select('*')
              .eq('id', operation.data.id)
              .single()

            if (existingData) {
              // Verificar si hay conflicto
              if (
                new Date(existingData.updated_at) >
                new Date(operation.data.updatedAt || '')
              ) {
                conflicts.push({
                  type: operation.data.type,
                  id: operation.data.id,
                  remoteData: existingData,
                  localData: operation.data
                })
                continue
              }
            }

            await supabase.from(operation.data.type).upsert({
              ...operation.data,
              user_id: user.id,
              updated_at: Date.now().toISOString()
            })

            processedOperations.push(operation.id)
            break

          case 'delete':
            await supabase
              .from(operation.data.type)
              .delete()
              .eq('id', operation.data.id)
              .eq('user_id', user.id)

            processedOperations.push(operation.id)
            break
        }
      } catch (error) {
        console.error('Error procesando operación:', error)
      }
    }

    return {
      data: {
        notes: syncedNotes,
        tasks: syncedTasks,
        links: syncedlinks
      },
      syncedOperations: processedOperations,
      conflicts
    }
  } catch (error) {
    console.error('Error en la sincronización:', error)
    throw createError({
      statusCode: 500,
      message: 'Error en la sincronización'
    })
  }
})
