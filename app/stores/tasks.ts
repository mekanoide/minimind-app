import { defineStore } from 'pinia'
import type { Priority, Progress, Task } from '../../types/content'
import { useDatabase } from '../composables/useDatabase'
import { useContextsStore } from './contexts'
import { liveQuery } from 'dexie'
import { tryCatch } from '../utils/result'

export const useTasksStore = defineStore('tasks', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const tasks = ref<Task[]>([])
  const sortBy = ref<string>('user')
  const sortOrder = ref<string>('asc')

  const priorityWeight: Record<Exclude<Priority, null>, number> = {
    high: 0,
    medium: 1,
    low: 2
  }

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(contextId: string) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Task>('tasks', contextId)
    )

    subscription = observable.subscribe((newTasks) => {
      tasks.value = newTasks
    })
  }

  // Resubscribe to tasks when the current context changes
  watch(
    () => contextsStore.currentContext?.id,
    (contextId) => {
      if (contextId !== undefined) {
        subscribe(contextId)
      }
    },
    { immediate: true }
  )

  /**
   * Mapping of sort options to sorting functions.
   */
  const sortStrategies: { [key: string]: (a: Task, b: Task) => number } = {
    user: (a: Task, b: Task) => b.position - a.position,
    priority: (a: Task, b: Task) => {
      const weightA = a.priority ? priorityWeight[a.priority] : 999
      const weightB = b.priority ? priorityWeight[b.priority] : 999
      return weightA - weightB
    },
    modification: (a: Task, b: Task) => a.updatedAt - b.updatedAt,
    creation: (a: Task, b: Task) => a.createdAt - b.createdAt,
    title: (a: Task, b: Task) => b.title.localeCompare(a.title) as number
  }

  const pendingTasks = computed(() => tasks.value.filter((n) => !n.completed))

  const completedTasks = computed(() => tasks.value.filter((n) => n.completed))

  const sortedPendingTasks = computed(() => {
    const sorted = [...pendingTasks.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  const sortedCompletedTasks = computed(() => {
    const sorted = [...completedTasks.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  const filteredTasks = computed(() => {
    return tasks.value
  })

  /** Tasks in the "pending" kanban column. */
  const pendingKanbanTasks = computed(() =>
    tasks.value
      .filter((t) => t.progress === 'pending' && !t.completed)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  )

  /** Tasks in the "ready" kanban column. */
  const readyTasks = computed(() =>
    tasks.value
      .filter((t) => t.progress === 'ready' && !t.completed)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  )

  /** Tasks in the "doing" kanban column. */
  const doingTasks = computed(() =>
    tasks.value
      .filter((t) => t.progress === 'doing' && !t.completed)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  )

  /** Tasks in the "done" kanban column. */
  const doneTasks = computed(() =>
    tasks.value
      .filter((t) => t.progress === 'done')
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  )

  /** All kanban columns grouped by progress state. */
  const kanbanColumns = computed(() => ({
    pending: pendingKanbanTasks.value,
    ready: readyTasks.value,
    doing: doingTasks.value,
    done: doneTasks.value
  }))

  async function getTaskById(id: string) {
    const task = await dbOps.getItemById<Task>('tasks', id)
    return task ? { ...task, labels: task.labels ?? [] } : null
  }

  async function addNewTask(payload: Partial<Task>): Promise<Task | null> {
    if (!contextsStore.currentContext) return null

    const newTask: Partial<Task> = {
      title: payload.title,
      contextSlot: contextsStore.currentContext.slot,
      contextId: contextsStore.currentContext.id,
      dueDate: payload.dueDate || undefined,
      completed: false,
      labels: [],
      position: tasks.value.length,
      progress: payload.progress ?? null
    }

    const result = await tryCatch(() => dbOps.addItem('tasks', newTask))
    if (!result.ok) {
      console.error('Failed to add task:', result.error)
      return null
    }
    return result.value as Task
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

    const result = await tryCatch(() => dbOps.updateItem('tasks', task))
    if (!result.ok) {
      console.error('Failed to update task:', result.error)
      return
    }

    const index = tasks.value.findIndex((c) => c.id === id)
    if (index !== -1 && tasks.value[index] !== undefined) {
      tasks.value[index] = { ...tasks.value[index], ...result.value }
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

  async function moveTasksToAnotherContext(ids: string[], contextId: string, slot: number) {
    for (const id of ids) {
      await updateTask({ id, contextId, contextSlot: slot })
    }
  }

  /**
   * Moves a task to a different kanban column, updating its progress and completed fields.
   * Moving to 'done' sets completed to true; any other column sets it to false.
   *
   * @param taskId - The ID of the task to move.
   * @param newProgress - The target kanban column.
   */
  async function moveTaskToColumn(taskId: string, newProgress: Progress) {
    const completed = newProgress === 'done'
    await updateTask({ id: taskId, progress: newProgress, completed })
  }

  /**
   * Migrates all tasks without a progress value to kanban states based on their completed field.
   * Incomplete tasks go to 'pending', completed tasks go to 'done'.
   * Idempotent: tasks that already have a progress value are skipped.
   */
  async function migrateTasksToKanban() {
    for (const task of tasks.value) {
      if (task.progress === null || task.progress === undefined) {
        const progress: Progress = task.completed ? 'done' : 'pending'
        await updateTask({ id: task.id, progress })
      }
    }
  }

  /**
   * Updates the position of tasks within a single kanban column after drag-and-drop.
   *
   * @param columnTasks - The reordered array of tasks in the column.
   */
  async function updateKanbanColumnOrder(columnTasks: Task[]) {
    const updatedTasks = columnTasks.map((task, index) => ({
      ...task,
      position: index,
      updatedAt: Date.now()
    }))
    const result = await tryCatch(() =>
      Promise.all(updatedTasks.map((task) => dbOps.updateItem('tasks', task)))
    )
    if (!result.ok) {
      console.error('Failed to update kanban column order:', result.error)
    }
  }

  async function updateTaskOrder(items: Task[]) {
    const updatedTasks = items.map((task, index) => ({
      ...task,
      position: index,
      updatedAt: Date.now()
    }))
    const result = await tryCatch(() =>
      Promise.all(updatedTasks.map((task) => dbOps.updateItem('tasks', task)))
    )
    if (!result.ok) {
      console.error('Failed to update task order:', result.error)
      return
    }
    tasks.value = [...updatedTasks]
  }

  return {
    tasks,
    sortedPendingTasks,
    sortedCompletedTasks,
    filteredTasks,
    kanbanColumns,
    pendingKanbanTasks,
    readyTasks,
    doingTasks,
    doneTasks,
    getTaskById,
    addNewTask,
    updateTask,
    removeTask,
    restoreTask,
    moveTasksToAnotherContext,
    updateTaskOrder,
    moveTaskToColumn,
    migrateTasksToKanban,
    updateKanbanColumnOrder
  }
})
