export type ClipboardCopyOptions = {
  /** Toast title shown after a successful copy. */
  successTitle: string
  /** Toast title shown on failure; omit to propagate the rejection. */
  errorTitle?: string
}

/**
 * Copies text to the clipboard and reports the result with the standard toast
 * wording and icons. Callers own the translated titles.
 */
export function useClipboardCopy() {
  const toast = useToast()

  async function copy(
    text: string,
    options: ClipboardCopyOptions
  ): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text)
      toast.add({ title: options.successTitle, icon: 'i-iconoven-check' })
      return true
    } catch (cause) {
      if (options.errorTitle === undefined) throw cause
      toast.add({
        title: options.errorTitle,
        icon: 'i-iconoven-alert-triangle'
      })
      return false
    }
  }

  return { copy }
}
