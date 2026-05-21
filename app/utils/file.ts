export const ALLOWED_EXTENSIONS = ['md', 'txt'] as const
export const MAX_FILE_SIZE = 4 * 1024 * 1024
export const ALLOWED_MIME_TYPES = [
  'text/plain',
  'text/markdown',
  'text/x-markdown'
]

export function extractTitleFromFilename(name: string): string {
  const idx = name.lastIndexOf('.')
  const base = idx > 0 ? name.slice(0, idx) : name
  return base || 'imported-note'
}

export function isValidExtension(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase()
  return ALLOWED_EXTENSIONS.includes(ext as typeof ALLOWED_EXTENSIONS[number])
}

export function isValidMimeType(mime: string): boolean {
  return ALLOWED_MIME_TYPES.includes(mime)
}

export function readFileAsText(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => resolve(null)
    reader.readAsText(file)
  })
}
