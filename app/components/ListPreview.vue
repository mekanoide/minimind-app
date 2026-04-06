<script setup lang="ts">
import { onLongPress } from '@vueuse/core'
import type { List } from '../../types/content'

const { t, locale } = useI18n()
const { isDesktop } = useDeviceType()
const listsStore = useListsStore()
const contextsStore = useContextsStore()

const filteredContent = computed(() => {
  return list.items.slice(0, 6)
})

const { list, selected } = defineProps<{
  list: List
  selected: boolean
}>()

const emit = defineEmits<{
  (e: 'long-press', event: PointerEvent): void
  (e: 'click'): void
}>()

const isShowingLabels = ref(false)
const localLabels = ref<string[]>([])

const contextMenuItems = [
  {
    label: t('manage_labels'),
    icon: 'i-mingcute-tag-line',
    onClick: () => handleManageLabels()
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-mingcute-forward-2-line',
    onClick: () => handleMoveToAnotherContext()
  },
  {
    label: list.favourite
      ? t('remove_from_favourites')
      : t('add_to_favourites'),
    icon: list.favourite ? 'i-mingcute-star-line' : 'i-mingcute-star-fill',
    onClick: () => handleToggleFavourite()
  },
  {
    label: t('lists.delete'),
    icon: 'i-mingcute-delete-line',
    onClick: () => handleDelete()
  }
]

const cardRef = ref<HTMLElement | null>(null)
let justLongPressed = false

function handleManageLabels() {
  localLabels.value = [...(list.labels || [])]
  isShowingLabels.value = true
}

watch(isShowingLabels, (showing) => {
  if (!showing) {
    listsStore.updateList({ id: list.id, labels: [...localLabels.value] })
  }
})

function handleMoveToAnotherContext() {
  contextsStore.openContextSwitcherForMove('lists', [list.id])
}

function handleToggleFavourite() {
  listsStore.toggleFavouriteList(list.id)
}

async function handleDelete() {
  await listsStore.removeList(list.id)

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('lists.deleted'),
    icon: 'i-mingcute-delete-line',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          if (!list) return
          await listsStore.restoreList(list.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

/**
 * Handles the long press event on the card, setting a flag to prevent the subsequent click.
 * @param event - The pointer event from the long press interaction.
 */
function handleLongPress(event: PointerEvent) {
  event.preventDefault()
  justLongPressed = true
  emit('long-press', event)
}

/**
 * Handles the click event, ignoring it if a long press just occurred.
 */
function handleClick() {
  if (justLongPressed) {
    justLongPressed = false
    return
  }
  emit('click')
}

onLongPress(cardRef, handleLongPress, {
  modifiers: {
    prevent: true,
    stop: true
  }
})
</script>

<template>
  <UContextMenu v-if="isDesktop" :items="contextMenuItems">
    <MasonryCard
      ref="cardRef"
      class="data-[selected='true']:ring-primary!"
      :data-selected="selected"
      @long-press="handleLongPress"
      @click="handleClick"
    >
      <!-- list card container -->
      <h3 v-if="list.title" class="font-bold">
        {{ list.title }}
      </h3>
      <ul v-if="list.items" class="mt-2">
        <li
          v-for="item in filteredContent"
          :key="item.position"
          class="border-b-1 border-neutral-900/10 dark:border-neutral-100/10 py-1 last:border-b-0 text-sm"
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
  <MasonryCard
    v-else
    ref="cardRef"
    class="data-[selected='true']:ring-primary!"
    :data-selected="selected"
    @long-press="handleLongPress"
    @click="handleClick"
  >
    <!-- list card container -->
    <h3 v-if="list.title" class="font-bold">
      {{ list.title }}
    </h3>
    <ul v-if="list.items" class="mt-2">
      <li
        v-for="item in filteredContent"
        :key="item.position"
        class="border-b-1 border-neutral-900/10 dark:border-neutral-100/10 py-1 last:border-b-0 text-sm"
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
  <ResponsiveDialog v-model="isShowingLabels">
    <LabelSelector v-model="localLabels" />
  </ResponsiveDialog>
</template>
