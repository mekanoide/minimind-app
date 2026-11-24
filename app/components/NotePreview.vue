<script setup lang="ts">
import type { Note } from "../../types/content";
import { renderMarkdownPreview } from "../utils/markdown-content";

const { t, locale } = useI18n();
const { isDesktop } = useDeviceType();
const notesStore = useNotesStore();

const { note, selected } = defineProps<{
  note: Note;
  selected: boolean;
}>();

const emit = defineEmits<{
  (e: "long-press", event: PointerEvent): void;
  (e: "click"): void;
}>();

const {
  isShowingLabels,
  localLabels,
  handleManageLabels,
  handleDelete,
  handleMoveToAnotherContext,
} = usePreviewItem({
  entityType: "notes",
  getId: () => note.id,
  getLabels: () => note.labels,
  deletedTitle: t("notes.deleted"),
  onLabelsUpdate: (labels) => notesStore.updateNote({ id: note.id, labels }),
  onDelete: () => notesStore.removeNote(note.id),
  onRestore: () => notesStore.restoreNote(note.id),
});

const { cardRef, handleLongPress, handleClick } = useCardLongPress(emit);

const contextMenuItems = computed(() => [
  {
    label: note.favourite ? t("remove_from_favourites") : t("add_to_favourites"),
    icon: note.favourite ? "i-mingcute-star-line" : "i-mingcute-star-fill",
    onClick: () => notesStore.toggleFavouriteNote(note.id),
  },
  {
    label: t("manage_labels"),
    icon: "i-mingcute-tag-line",
    onClick: handleManageLabels,
  },
  {
    label: t("move_to_another_context"),
    icon: "i-mingcute-forward-2-line",
    onClick: handleMoveToAnotherContext,
  },
  {
    label: t("notes.delete"),
    icon: "i-mingcute-delete-line",
    onClick: handleDelete,
  },
]);

const preview = computed(() =>
  renderMarkdownPreview(note.preview || note.content || "")
);
</script>

<template>
  <UContextMenu :disabled="!isDesktop" :items="contextMenuItems">
    <MasonryCard
      ref="cardRef"
      class="data-[selected='true']:ring-primary!"
      :selected="selected"
      @long-press="handleLongPress"
      @click="handleClick"
    >
      <h3 v-if="note.title" class="font-bold">
        {{ note.title }}
      </h3>
      <div v-if="preview" class="markdown-preview text-sm line-clamp-3 mt-2" v-html="preview" />
      <LabelList v-if="note.labels?.length > 0" :labels="note.labels" class="mt-2" />
      <footer class="mt-2">
        <span class="text-xs text-neutral-500">
          <NuxtTime
            :locale="locale"
            :datetime="note.updatedAt"
            date-style="short"
            time-style="short"
          />
        </span>
      </footer>
    </MasonryCard>
    <ResponsiveDialog v-model="isShowingLabels">
      <LabelSelector v-model="localLabels" />
    </ResponsiveDialog>
  </UContextMenu>
</template>
