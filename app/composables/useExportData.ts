import JSZip from 'jszip'
import type {
  Context,
  Note,
  Task,
  List,
  Label,
  JournalEntry
} from '../../types/content'

function sanitizeFilename(name: string): string {
  return (
    name
      // Control characters are exactly what a file name must not contain.
      // oxlint-disable-next-line no-control-regex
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

/**
 * Resolves label IDs to their display names.
 * @param labelIds - Array of label IDs from the entity.
 * @param labelMap - Map of label ID to label name.
 */
function resolveLabels(
  labelIds: string[] | undefined,
  labelMap: Map<string, string>
): string[] {
  return (labelIds ?? [])
    .map((id) => labelMap.get(id))
    .filter((name): name is string => Boolean(name))
}

/**
 * Appends favourite/labels metadata block to the markdown lines.
 * @param lines - The lines array to push into.
 * @param favourite - Whether the entity is marked as favourite.
 * @param labels - Resolved label names.
 */
function appendMetadataBlock(
  lines: string[],
  favourite: boolean,
  labels: string[]
): void {
  if (favourite || labels.length > 0) {
    if (favourite) lines.push('> Favourite')
    if (labels.length > 0) lines.push(`> Labels: ${labels.join(', ')}`)
    lines.push('')
  }
}

function noteToMarkdown(note: Note, labelMap: Map<string, string>): string {
  const labels = resolveLabels(note.labels, labelMap)
  const lines: string[] = [`# ${note.title}`, '']
  appendMetadataBlock(lines, note.favourite, labels)
  lines.push(note.content)
  return lines.join('\n')
}

function listToMarkdown(list: List, labelMap: Map<string, string>): string {
  const labels = resolveLabels(list.labels, labelMap)
  const lines: string[] = [`# ${list.title}`, '']
  appendMetadataBlock(lines, list.favourite, labels)

  const sortedItems = [...list.items].sort((a, b) => a.position - b.position)
  for (const item of sortedItems) {
    const checkbox = item.checked ? '[x]' : '[ ]'
    lines.push(`- ${checkbox} ${item.title}`)
    if (item.description) lines.push(`  ${item.description}`)
    if (item.url) lines.push(`  ${item.url}`)
  }

  return lines.join('\n')
}

function taskToMarkdown(task: Task, labelMap: Map<string, string>): string {
  const labels = resolveLabels(task.labels, labelMap)

  const lines: string[] = ['---']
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
  if (task.description) lines.push(task.description)

  return lines.join('\n')
}

/**
 * Converts a journal entry to a markdown string with a timestamp header.
 * @param entry - The journal entry to convert.
 * @returns A markdown-formatted string.
 */
function entryToMarkdown(entry: JournalEntry): string {
  const date = new Date(entry.createdAt)
  const lines: string[] = [`> ${date.toLocaleString()}`, '', entry.content]
  return lines.join('\n')
}

/**
 * Formats a timestamp as a filename-safe date-time string.
 * @param timestamp - Unix timestamp in milliseconds.
 * @returns A string like "2026-03-22 10-30".
 */
function formatDateTimeForFilename(timestamp: number): string {
  const date = new Date(timestamp)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d} ${h}-${min}`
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

      const exportConfigs = [
        {
          table: 'notes' as const,
          folder: 'notes',
          toMarkdown: noteToMarkdown
        },
        {
          table: 'lists' as const,
          folder: 'lists',
          toMarkdown: listToMarkdown
        },
        { table: 'tasks' as const, folder: 'tasks', toMarkdown: taskToMarkdown }
      ] as const

      for (const { table, folder, toMarkdown } of exportConfigs) {
        const items = await dbOps.getItemsByContext<Note & List & Task>(
          table,
          context.id
        )
        if (items.length > 0) {
          const subFolder = contextFolder.folder(folder)!
          const usedNames = new Set<string>()
          for (const item of items) {
            const filename = getUniqueFilename(
              sanitizeFilename(item.title),
              usedNames,
              '.md'
            )
            subFolder.file(filename, toMarkdown(item as never, labelMap))
          }
        }
      }

      // Export journal entries
      const entries = await dbOps.getItemsByContext<JournalEntry>(
        'entries',
        context.id
      )
      if (entries.length > 0) {
        const journalFolder = contextFolder.folder('journal')!
        const usedNames = new Set<string>()
        for (const entry of entries) {
          const filename = getUniqueFilename(
            formatDateTimeForFilename(entry.createdAt),
            usedNames,
            '.md'
          )
          journalFolder.file(filename, entryToMarkdown(entry))
        }
      }
    }

    const blob = await zip.generateAsync({ type: 'blob' })
    triggerDownload(blob, `${rootName}.zip`)
  }

  return { exportAllData }
}
