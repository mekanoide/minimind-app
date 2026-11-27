import JSZip from 'jszip'
import type { Document, Label } from '../../types/v6'
import { getDocuments } from '../services/document-records'
import { db } from '../services/db'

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

/**
 * `Untitled.md`, `Untitled-2.md`, … (ADR-0002). The title is the file name, so
 * a space folder can only hold one file per name.
 */
function getUniqueFilename(
  name: string,
  usedNames: Set<string>,
  extension: string
): string {
  const base = name.replace(/\.md$/, '')
  let candidate = `${base}${extension}`
  let counter = 2
  while (usedNames.has(candidate)) {
    candidate = `${base}-${counter}${extension}`
    counter++
  }
  usedNames.add(candidate)
  return candidate
}

function resolveLabels(
  labelIds: string[] | undefined,
  labelMap: Map<string, string>
): string[] {
  return (labelIds ?? [])
    .map((id) => labelMap.get(id))
    .filter((name): name is string => Boolean(name))
}

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/**
 * Serialises a Document as Markdown plus YAML front-matter (ADR-0002). The
 * title lives in the file name, not in the body. `labels` and the timestamps
 * extend the ADR's front-matter so an export does not lose graph metadata.
 */
export function documentToMarkdown(
  document: Document,
  labels: string[]
): string {
  const lines = ['---']
  if (document.status) lines.push(`status: ${document.status}`)
  if (document.due !== null) lines.push(`due: ${isoDate(document.due)}`)
  if (document.priority) lines.push(`priority: ${document.priority}`)
  if (document.position !== null) lines.push(`position: ${document.position}`)
  if (document.favourite) lines.push('favourite: true')
  if (labels.length > 0) lines.push(`labels: [${labels.join(', ')}]`)
  lines.push(`created: ${isoDate(document.createdAt)}`)
  lines.push(`updated: ${isoDate(document.updatedAt)}`)
  lines.push('---')

  return `${lines.join('\n')}\n\n${document.body}`.trimEnd()
}

export function useExportData() {
  async function exportAllData(): Promise<void> {
    const zip = new JSZip()
    const rootName = `minimind-export-${isoDate(Date.now())}`
    const root = zip.folder(rootName)!

    const spaces = (await db.spaces.toArray()).filter(
      (space) => space.deletedAt === null
    )
    const labels = await db.space_labels.toArray()
    const labelMap = new Map<string, string>(
      labels.map((label: Label) => [label.id, label.name])
    )
    const summaries = (await db.documents.toArray()).filter(
      (candidate) => candidate.deletedAt === null
    )
    const documents = await getDocuments(
      db,
      summaries.map((summary) => summary.id)
    )

    const usedSpaceNames = new Set<string>()
    const exported = new Set<string>()

    for (const space of spaces) {
      const folder = root.folder(
        getUniqueFilename(sanitizeFilename(space.name), usedSpaceNames, '')
      )!
      const usedNames = new Set<string>()
      for (const doc of documents.filter(
        (candidate) => candidate.spaceId === space.id
      )) {
        exported.add(doc.id)
        const filename = getUniqueFilename(
          sanitizeFilename(doc.title),
          usedNames,
          '.md'
        )
        folder.file(filename, documentToMarkdown(doc, resolveLabels(doc.labels, labelMap)))
      }
    }

    // A Document whose Space is gone still has to travel: keep it at the root.
    const orphans = documents.filter((candidate) => !exported.has(candidate.id))
    const usedRootNames = new Set<string>()
    for (const doc of orphans) {
      root.file(
        getUniqueFilename(sanitizeFilename(doc.title), usedRootNames, '.md'),
        documentToMarkdown(doc, resolveLabels(doc.labels, labelMap))
      )
    }

    const blob = await zip.generateAsync({ type: 'blob' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${rootName}.zip`
    a.click()
    URL.revokeObjectURL(url)
  }

  return { exportAllData }
}
