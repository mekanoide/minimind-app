import JSZip from 'jszip'
import type { Context, Note, Task, List, Label } from '../../types/content'

function sanitizeFilename(name: string): string {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'Untitled'
  )
}

function getUniqueFilename(
  name: string,
  usedNames: Set<string>,
  extension: string
): string {
  let candidate = `${name}${extension}`
  let counter = 1
  while (usedNames.has(candidate)) {
    candidate = `${name} (${counter})${extension}`
    counter++
  }
  usedNames.add(candidate)
  return candidate
}

function noteToMarkdown(note: Note, labelMap: Map<string, string>): string {
  const labels = (note.labels ?? [])
    .map((id) => labelMap.get(id))
    .filter(Boolean)

  const lines: string[] = []
  lines.push(`# ${note.title}`)
  lines.push('')

  if (note.favourite || labels.length > 0) {
    if (note.favourite) lines.push('> Favourite')
    if (labels.length > 0) lines.push(`> Labels: ${labels.join(', ')}`)
    lines.push('')
  }

  lines.push(note.content)

  return lines.join('\n')
}

function listToMarkdown(list: List, labelMap: Map<string, string>): string {
  const labels = (list.labels ?? [])
    .map((id) => labelMap.get(id))
    .filter(Boolean)

  const lines: string[] = []
  lines.push(`# ${list.title}`)
  lines.push('')

  if (list.favourite || labels.length > 0) {
    if (list.favourite) lines.push('> Favourite')
    if (labels.length > 0) lines.push(`> Labels: ${labels.join(', ')}`)
    lines.push('')
  }

  const sortedItems = [...list.items].sort((a, b) => a.position - b.position)
  for (const item of sortedItems) {
    const checkbox = item.checked ? '[x]' : '[ ]'
    lines.push(`- ${checkbox} ${item.title}`)
    if (item.description) {
      lines.push(`  ${item.description}`)
    }
    if (item.url) {
      lines.push(`  ${item.url}`)
    }
  }

  return lines.join('\n')
}

function taskToMarkdown(task: Task, labelMap: Map<string, string>): string {
  const labels = (task.labels ?? [])
    .map((id) => labelMap.get(id))
    .filter(Boolean)

  const lines: string[] = []
  lines.push('---')
  lines.push(`completed: ${task.completed}`)
  if (task.priority) lines.push(`priority: ${task.priority}`)
  if (task.dueDate)
    lines.push(`dueDate: ${new Date(task.dueDate).toISOString()}`)
  if (labels.length > 0) lines.push(`labels: [${labels.join(', ')}]`)
  lines.push(`created: ${new Date(task.createdAt).toISOString()}`)
  lines.push(`updated: ${new Date(task.updatedAt).toISOString()}`)
  lines.push('---')
  lines.push('')
  lines.push(`# ${task.title}`)
  lines.push('')
  if (task.description) {
    lines.push(task.description)
  }

  return lines.join('\n')
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function formatDateForFilename(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function useExportData() {
  const dbOps = useDatabase()

  async function exportAllData(): Promise<void> {
    const zip = new JSZip()
    const rootName = `minimind-export-${formatDateForFilename()}`
    const root = zip.folder(rootName)!

    const contexts = await dbOps.getItems<Context>('contexts')
    const allLabels = await dbOps.getItems<Label>('labels')
    const labelMap = new Map(allLabels.map((l) => [l.id, l.name]))

    const usedContextNames = new Set<string>()

    for (const context of contexts) {
      const contextFolderName = getUniqueFilename(
        sanitizeFilename(context.name),
        usedContextNames,
        ''
      )
      const contextFolder = root.folder(contextFolderName)!

      // Notes
      const notes = await dbOps.getItemsByContext<Note>('notes', context.slot)
      if (notes.length > 0) {
        const notesFolder = contextFolder.folder('notes')!
        const usedNames = new Set<string>()
        for (const note of notes) {
          const filename = getUniqueFilename(
            sanitizeFilename(note.title),
            usedNames,
            '.md'
          )
          notesFolder.file(filename, noteToMarkdown(note, labelMap))
        }
      }

      // Lists
      const lists = await dbOps.getItemsByContext<List>('lists', context.slot)
      if (lists.length > 0) {
        const listsFolder = contextFolder.folder('lists')!
        const usedNames = new Set<string>()
        for (const list of lists) {
          const filename = getUniqueFilename(
            sanitizeFilename(list.title),
            usedNames,
            '.md'
          )
          listsFolder.file(filename, listToMarkdown(list, labelMap))
        }
      }

      // Tasks
      const tasks = await dbOps.getItemsByContext<Task>('tasks', context.slot)
      if (tasks.length > 0) {
        const tasksFolder = contextFolder.folder('tasks')!
        const usedNames = new Set<string>()
        for (const task of tasks) {
          const filename = getUniqueFilename(
            sanitizeFilename(task.title),
            usedNames,
            '.md'
          )
          tasksFolder.file(filename, taskToMarkdown(task, labelMap))
        }
      }
    }

    const blob = await zip.generateAsync({ type: 'blob' })
    triggerDownload(blob, `${rootName}.zip`)
  }

  return { exportAllData }
}
