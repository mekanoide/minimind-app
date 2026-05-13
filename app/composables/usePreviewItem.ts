interface UsePreviewItemOptions {
  entityType: 'notes' | 'tasks' | 'lists'
  getId: () => string
  getLabels: () => string[] | undefined
  deletedTitle: string
  onLabelsUpdate: (labels: string[]) => void
  onDelete: () => Promise<void>
  onRestore: () => Promise<void>
}

export function usePreviewItem({
  entityType,
  getId,
  getLabels,
  deletedTitle,
  onLabelsUpdate,
  onDelete,
  onRestore,
}: UsePreviewItemOptions) {
  const { t } = useI18n()
  const toast = useToast()
  const contextsStore = useContextsStore()

  const isShowingLabels = ref(false)
  const localLabels = ref<string[]>([])

  function handleManageLabels() {
    localLabels.value = [...(getLabels() || [])]
    isShowingLabels.value = true
  }

  watch(isShowingLabels, (showing) => {
    if (!showing) {
      onLabelsUpdate([...localLabels.value])
    }
  })

  async function handleDelete() {
    await onDelete()
    const toastInstance = toast.add({
      title: deletedTitle,
      icon: 'i-mingcute-delete-line',
      duration: 5000,
      actions: [
        {
          label: t('undo'),
          size: 'md',
          onClick: async () => {
            await onRestore()
            toast.remove(toastInstance.id)
          }
        }
      ]
    })
  }

  function handleMoveToAnotherContext() {
    contextsStore.openContextSwitcherForMove(entityType, [getId()])
  }

  return {
    isShowingLabels,
    localLabels,
    handleManageLabels,
    handleDelete,
    handleMoveToAnotherContext,
  }
}
