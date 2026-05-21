<script setup lang="ts">
import type { List } from '../../types/content'

const { t, locale } = useI18n()
const { isDesktop } = useDeviceType()
const listsStore = useListsStore()

const { list, selected } = defineProps<{
  list: List
  selected: boolean
}>()

const emit = defineEmits<{
  (e: 'long-press', event: PointerEvent): void
  (e: 'click'): void
}>()

const {
  isShowingLabels,
  localLabels,
  handleManageLabels,
  handleDelete,
  handleMoveToAnotherContext
} = usePreviewItem({
  entityType: 'lists',
  getId: () => list.id,
  getLabels: () => list.labels,
  deletedTitle: t('lists.deleted'),
  onLabelsUpdate: (labels) => listsStore.updateList({ id: list.id, labels }),
  onDelete: () => listsStore.removeList(list.id),
  onRestore: () => listsStore.restoreList(list.id)
})

const { cardRef, handleLongPress, handleClick } = useCardLongPress(emit)

const contextMenuItems = computed(() => [
  {
    label: list.favourite
      ? t('remove_from_favourites')
      : t('add_to_favourites'),
    icon: list.favourite ? 'i-mingcute-star-line' : 'i-mingcute-star-fill',
    onClick: () => listsStore.toggleFavouriteList(list.id)
  },
  {
    label: t('manage_labels'),
    icon: 'i-mingcute-tag-line',
    onClick: handleManageLabels
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-mingcute-forward-2-line',
    onClick: handleMoveToAnotherContext
  },
  {
    label: t('lists.delete'),
    icon: 'i-mingcute-delete-line',
    onClick: handleDelete
  }
])

const filteredContent = computed(() => list.items.slice(0, 6))
</script>

<template>
  <UContextMenu :disabled="!isDesktop" :items="contextMenuItems">
    <MasonryCard
      ref="cardRef"
      class="data-[selected='true']:ring-primary!"
      :data-selected="selected"
      @long-press="handleLongPress"
      @click="handleClick"
    >
      <h3 v-if="list.title" class="font-bold">
        {{ list.title }}
      </h3>
      <ul v-if="list.items" class="mt-2">
        <li
          v-for="item in filteredContent"
          :key="item.position"
          class="border-b border-neutral-900/10 dark:border-neutral-100/10 py-1 last:border-b-0 text-sm"
        >
          {{ item.title }}
        </li>
      </ul>
      <LabelList
        v-if="list.labels?.length > 0"
        :labels="list.labels"
        class="mt-2"
      />
      <footer class="mt-2">
        <span class="text-xs text-neutral-500">
          <NuxtTime
            :locale="locale"
            :datetime="list.updatedAt"
            date-style="short"
            time-style="short"
          />
        </span>
      </footer>
    </MasonryCard>
  </UContextMenu>
  <ResponsiveDialog v-model="isShowingLabels">
    <LabelSelector v-model="localLabels" />
  </ResponsiveDialog>
</template>
