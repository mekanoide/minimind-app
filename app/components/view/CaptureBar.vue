<script setup lang="ts">
import type { DocumentType } from '../../../types/v6'

const props = defineProps<{
  /** Which View owns the draft slot, so drafts never leak between Views. */
  draftKey: string
  /** Collection the captured Document belongs to. */
  type: DocumentType
}>()

const spacesStore = useSpacesStore()
const searchStore = useSearchStore()
const composer = useTemplateRef<{ focus: () => void }>('composer')

useCaptureShortcut(composer)

const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useDocumentDraftComposer(props.type)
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
