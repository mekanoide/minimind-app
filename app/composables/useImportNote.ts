import {
  isValidExtension,
  isValidMimeType,
  MAX_FILE_SIZE,
  extractTitleFromFilename,
  readFileAsText
} from '../utils/file'

export function useImportNote() {
  const notesStore = useNotesStore()
  const { t } = useI18n()
  const toast = useToast()

  let fileInput: HTMLInputElement | null = null
  let isUnmounted = false

  onUnmounted(() => {
    isUnmounted = true
  })

  function createFileInput(): HTMLInputElement {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.md,.txt'
    input.addEventListener('change', handleFileSelect)
    return input
  }

  async function handleFileSelect(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (!file) return

    if (!isValidExtension(file.name)) {
      toast.add({ title: t('notes.import_invalid_type'), color: 'error' })
      resetInput()
      return
    }

    if (!isValidMimeType(file.type)) {
      toast.add({ title: t('notes.import_invalid_type'), color: 'error' })
      resetInput()
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      toast.add({ title: t('notes.import_too_large'), color: 'error' })
      resetInput()
      return
    }

    const content = await readFileAsText(file)
    if (content === null) {
      toast.add({ title: t('notes.import_error'), color: 'error' })
      resetInput()
      return
    }

    if (isUnmounted) return

    const title = extractTitleFromFilename(file.name)
    const note = await notesStore.importNote(title, content)

    if (!note) {
      toast.add({ title: t('notes.import_error'), color: 'error' })
      resetInput()
      return
    }

    navigateTo(`/notes/${note.id}`)
  }

  function openFilePicker(): void {
    if (!fileInput) {
      fileInput = createFileInput()
    }
    fileInput.click()
  }

  function resetInput(): void {
    if (fileInput) {
      fileInput.value = ''
    }
  }

  return { openFilePicker }
}
