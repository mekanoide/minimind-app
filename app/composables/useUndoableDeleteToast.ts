/**
 * Standard soft-delete feedback: a toast with an Undo action that runs the
 * caller's restore callback and dismisses itself.
 */
export function useUndoableDeleteToast() {
  const toast = useToast()
  const { t } = useI18n()

  function showUndoableDelete(
    title: string,
    restore: () => Promise<void> | void
  ): void {
    const toastInstance = toast.add({
      title,
      icon: 'i-iconoven-trash',
      duration: 5000,
      actions: [
        {
          label: t('undo'),
          size: 'md',
          onClick: async () => {
            await restore()
            toast.remove(toastInstance.id)
          }
        }
      ]
    })
  }

  return { showUndoableDelete }
}
