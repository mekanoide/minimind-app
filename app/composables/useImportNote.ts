const MAX_FILE_SIZE = 4 * 1024 * 1024

export function useImportNote() {
  const notesStore = useNotesStore()
  const { t } = useI18n()
  const toast = useToast()

  let fileInput: HTMLInputElement | null = null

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

    const ext = file.name.split('.').pop()?.toLowerCase()
    if (ext !== 'md' && ext !== 'txt') {
      toast.add({
        title: t('notes.import_invalid_type'),
        color: 'error'
      })
      resetInput()
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      toast.add({
        title: t('notes.import_too_large'),
        color: 'error'
      })
      resetInput()
      return
    }

    const content = await readFileAsText(file)
    if (content === null) {
      toast.add({
        title: t('notes.import_error'),
        color: 'error'
      })
      resetInput()
      return
    }

    const title = file.name.replace(/\.(md|txt)$/i, '')

    const note = await notesStore.importNote(title, content)
    if (note) {
      navigateTo(`/notes/${note.id}`)
    }

    resetInput()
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

  function readFileAsText(file: File): Promise<string | null> {
    return new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => resolve(null)
      reader.readAsText(file)
    })
  }

  return { openFilePicker }
}
