import { defineStore } from 'pinia'
import type { Task } from '../../types/content'
import { useDatabase } from '../composables/useDatabase'
import { useContextsStore } from './contexts'
import { liveQuery } from 'dexie'

export const useTasksStore = defineStore('tasks', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const tasks = ref<Task[]>([])

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(slot: number) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Task>('tasks', slot)
    )

    subscription = observable.subscribe((newTasks) => {
      tasks.value = newTasks
    })
  }

  // Resubscribe to notes when the current context changes
  watch(
    () => contextsStore.currentContext?.slot,
    (slot) => {
      if (slot !== undefined) {
        subscribe(slot)
      }
    },
    { immediate: true }
  )

  const filteredTasks = computed(() => {
    return tasks.value
  })

  async function loadTasks() {
    if (!contextsStore.currentContext) {
      tasks.value = []
      return
    }

    const contextTasks = await dbOps.getItemsByContext<Task>(
      'tasks',
      contextsStore.currentContext.slot
    )
    tasks.value = contextTasks
  }

  async function getTaskById(id: string) {
    const task = await dbOps.getItemById<Task>('tasks', id)
    return task ? { ...task } : null
  }

  async function addNewTask(payload: Partial<Task>): Promise<void> {
    if (!contextsStore.currentContext) {
      return
    }

    console.log('payload', payload)
    const newTask: Partial<Task> = {
      title: payload.title,
      contextSlot: contextsStore.currentContext.slot,
      dueDate: payload.dueDate || undefined,
      progress: 'pending',
      position: tasks.value.length
    }

    try {
      const createdTask = await dbOps.addItem('tasks', newTask)
      tasks.value.push(createdTask as Task)
    } catch (error) {
      console.error('Error creating task', error)
    }
  }

  /**
   * Updates a task in the store and database by its ID with the provided changes.
   *
   * @param id - The ID of the task to be updated.
   * @param updates - An object containing the changes to be applied to the task.
   *
   * This function sets the error state to null, finds the task in the store,
   * applies the updates, sets a new updatedAt timestamp, and updates the task
   * in the database. It also refreshes the task in the store and updates the
   * currentTask reference if it matches the updated task.
   */

  async function updateTask(task: Partial<Task & { id: string }>) {
    if (!task.id) return
    const id = task.id

    try {
      const updatedTask = await dbOps.updateItem('tasks', task)
      const index = tasks.value.findIndex((c) => c.id === id)
      if (index !== -1 && tasks.value[index] !== undefined) {
        tasks.value[index] = {
          ...tasks.value[index],
          ...updatedTask
        }
      }
    } catch (error) {
      console.error(error)
    }
  }

  /**
   * Marks a task as deleted in the store and database by its ID.
   *
   * @param id - The ID of the task to be deleted.
   *
   * This function sets the `deletedAt` property of the task to the current date
   * and time, and updates the task in the database. It also removes the task
   * from the store's task list.
   */
  async function removeTask(id: string) {
    await dbOps.updateItem('tasks', { id: id, deletedAt: Date.now() })
  }

  /**
   * Restores a task that was previously marked as deleted.
   *
   * @param id - The ID of the task to be restored.
   *
   * This function sets the `deletedAt` property of the task to null, and
   * updates the task in the database. It also adds the task back to the
   * store's task list.
   */
  async function restoreTask(id: string) {
    await dbOps.updateItem('tasks', { id: id, deletedAt: null })
  }

  /**
   * Updates the order of tasks in the store and database.
   *
   * @param items - An array of Task objects representing the new order.
   *
   * This function maps through the provided tasks, updating their position
   * based on their index in the array and setting a new updatedAt timestamp.
   * It then updates these tasks in the database and refreshes the store's
   * task list with the new order.
   */

  async function updateTaskOrder(items: Task[]) {
    const updatedTasks = items.map((task, index) => ({
      ...task,
      position: index,
      updatedAt: Date.now()
    }))
    await Promise.all(
      updatedTasks.map((task) => dbOps.updateItem('tasks', task))
    )
    tasks.value = [...updatedTasks]
  }

  return {
    tasks,
    filteredTasks,
    loadTasks,
    getTaskById,
    addNewTask,
    updateTask,
    removeTask,
    restoreTask,
    updateTaskOrder
  }
})
