<script setup lang="ts">
const props = defineProps<{
  /** Which View owns the draft slot, so drafts never leak between Views. */
  draftKey: string
}>()

const spacesStore = useSpacesStore()
const searchStore = useSearchStore()
const composer = useTemplateRef<{ focus: () => void }>('composer')

useCaptureShortcut(composer)

const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useDocumentDraftComposer()
</script>

<template>
  <DocumentComposer
    ref="composer"
    v-show="!searchStore.isOpen"
    :content-placeholder="$t('add_placeholder')"
    :title-placeholder="$t('title_placeholder')"
    :draft-key="props.draftKey"
    :disabled="spacesStore.isCurrentSpaceReadOnly"
    @save="handleComposerSave"
    @close="handleComposerClose"
    @expand="handleExpandNote"
  />
</template>
