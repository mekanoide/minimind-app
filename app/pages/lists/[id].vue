<script setup lang="ts">
import { useListsStore } from '../../stores/lists'
import type { List, ListItem } from '../../../types/content'
import draggable from 'vuedraggable'

definePageMeta({
  layout: 'headerless'
})

const route = useRoute()
const listsStore = useListsStore()
const contextsStore = useContextsStore()

const { t } = useI18n()
const searchStore = useSearchStore()

const list = ref<List | null>(null)
const isShowingMenu = ref<boolean>(false)
const isShowingLabels = ref<boolean>(false)
const isEditingItem = ref<boolean>(false)
const isInitialLoad = ref<boolean>(true)
const itemToEdit = ref<ListItem | null>(null)

const menuItems = [
  {
    label: list.value ? t('remove_from_favourites') : t('add_to_favourites'),
    icon: 'i-tabler-star',
    onClick: handleToggleFavourite
  },
  {
    label: t('lists.export'),
    icon: 'i-tabler-download',
    onClick: handleExport
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-tabler-arrow-left-from-arc',
    onClick: handleMoveToAnotherContext
  },
  {
    label: t('lists.delete'),
    icon: 'i-tabler-trash',
    onClick: handleDelete
  }
]

async function handleToggleFavourite() {
  if (!list.value) return
  listsStore.toggleFavouriteList(list.value.id)
}

const listItems = computed({
  get() {
    if (!list.value) return []

    return [...list.value.items].toSorted(
      (a, b) => (a.position ?? 0) - (b.position ?? 0)
    )
  },
  set(newItems: ListItem[]) {
    if (!list.value) return
    console.log('newItems', newItems)
    const updatedListOrder = updateListOrder(newItems)
    list.value.items = updatedListOrder
  }
})

function updateListOrder(items: ListItem[]): ListItem[] {
  return items.map((item, index) => {
    return {
      ...item,
      position: index
    }
  })
}

async function handleExport() {
  if (!list.value) return

  /*   const blob = new Blob([list.value.items], { type: 'text/markdown' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${list.value.title || 'list'}.md`
  a.click()
  URL.revokeObjectURL(url) */
}

function handleMoveToAnotherContext() {
  if (!list.value) return
  contextsStore.openContextSwitcherForMove('lists', [list.value.id])
}

async function updateList() {
  if (!list.value || !list.value.id) return

  const rawList = toRaw(list.value)

  const listUpdates = {
    ...rawList,
    items: rawList.items ? [...rawList.items] : []
  }
  await listsStore.updateList(listUpdates)
}

function handleBack() {
  navigateTo('/lists')
}

function handleItemUpdate(updatedItem: ListItem, index: number) {
  if (!list.value) return

  console.log(updatedItem)

  if (!updatedItem.title.trim()) {
    list.value.items.splice(index, 1)
  } else {
    list.value.items[index] = updatedItem
  }
}

function handleCloseItemEdition() {
  isEditingItem.value = false
}

/**
 * Deletes a list and adds a toast notification that allows the user to undo the deletion.
 * @returns A promise that resolves when the list is deleted.
 */
async function handleDelete() {
  if (!list.value) return

  await listsStore.removeList(list.value.id)
  navigateTo('/lists')

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('lists.deleted'),
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        onClick: async () => {
          if (!list.value) return
          await listsStore.restoreList(list.value.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

function handleEditItem(index: number) {
  if (!list.value) return
  itemToEdit.value = list.value.items[index] as ListItem
  isEditingItem.value = true
}

function handleFinishItemEdition() {
  isEditingItem.value = false
  itemToEdit.value = null
}

function handleRemoveItem() {
  if (!list.value) return
  list.value.items.splice(itemToEdit.value!.position, 1)
  list.value.items = updateListOrder(list.value.items)
  isEditingItem.value = false
  itemToEdit.value = null
}

function handleAddNewItem(item: Partial<ListItem>) {
  if (!list.value || !item.title) return
  const newItem: ListItem = {
    ...item,
    position: list.value.items.length
  } as ListItem
  list.value.items.push(newItem)
}

// List search
const matchingItemIndices = computed(() => {
  const term = searchStore.searchTerm.toLowerCase()
  if (!term || !list.value) return []
  return listItems.value
    .map((item, index) =>
      item.title?.toLowerCase().includes(term) ? index : -1
    )
    .filter((i) => i !== -1)
})

watch(
  () => searchStore.searchTerm,
  () => {
    searchStore.currentMatchIndex = 0
    searchStore.totalMatches = matchingItemIndices.value.length
  }
)

watch(
  () => searchStore.currentMatchIndex,
  (index) => {
    const itemIndex = matchingItemIndices.value[index]
    if (itemIndex === undefined) return
    nextTick(() => {
      document
        .querySelector(`[data-list-item-index="${itemIndex}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
)

function handleSearchKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
    e.preventDefault()
    searchStore.open()
  }
}

onMounted(async () => {
  const listId = route.params.id as string
  list.value = await listsStore.getListById(listId)
  document.addEventListener('keydown', handleSearchKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleSearchKeydown)
  searchStore.close()
})

// Observe changes in items and title
watchDebounced(
  list,
  () => {
    if (isInitialLoad.value) {
      isInitialLoad.value = false
      console.log('Initial load finished')
      return
    }
    updateList()
  },
  {
    deep: true,
    debounce: 500
  }
)
</script>

<template>
  <article>
    <Transition name="slide-up">
      <DocumentHeader v-if="!searchStore.isOpen">
        <template #left>
          <UButton
            variant="ghost"
            icon="i-tabler-arrow-left"
            :aria-label="$t('back')"
            :ui="{ base: 'text-current hover:bg-white/20' }"
            @click="handleBack"
          />
          <EditableTextField
            v-if="list"
            v-model="list.title"
            class="font-bold flex-1"
            :placeholder="$t('title_placeholder')"
            tag="h1"
          />
        </template>
        <template #right>
          <UButton
            variant="ghost"
            icon="i-tabler-search"
            class="text-inherit"
            :aria-label="$t('document_search.open')"
            @click="searchStore.open()"
          />
          <ResponsivePopover v-model="isShowingLabels">
            <UButton
              variant="ghost"
              icon="i-tabler-tag"
              class="text-inherit"
              :aria-label="$t('manage_labels')"
            />
            <template #content>
              <LabelSelector v-if="list" v-model="list.labels" />
            </template>
          </ResponsivePopover>
          <ResponsiveMenu v-model="isShowingMenu" :items="menuItems">
            <UButton
              variant="ghost"
              icon="i-tabler-dots-vertical"
              class="text-inherit"
              :aria-label="$t('open_menu')"
            />
          </ResponsiveMenu>
        </template>
      </DocumentHeader>
      <DocumentSearchBar v-else />
    </Transition>
    <div class="flex flex-col px-4 pb-4 mt-20">
      <draggable
        v-if="list"
        v-model="listItems"
        class="flex-1 overflow-y-auto"
        :animation="200"
        :delay="200"
        ghost-class="ghost"
        chosen-class="chosen"
        item-key="id"
        tag="ul"
      >
        <template #item="{ element: listItem, index }">
          <ListItem
            :model-value="listItem"
            :index="index"
            :highlight-term="
              searchStore.isOpen ? searchStore.searchTerm : undefined
            "
            :data-list-item-index="index"
            @update:model-value="handleItemUpdate(listItem, index)"
            @edit="handleEditItem(index)"
          />
        </template>
      </draggable>
      <NewListItem
        class="py-4 sticky bottom-0 z-0 dark:bg-neutral-900 bg-neutral-200"
        :disabled="listItems.length >= 999"
        @add="handleAddNewItem"
      />
    </div>
    <ResponsiveDialog
      v-if="itemToEdit"
      v-model="isEditingItem"
      @close="handleCloseItemEdition"
    >
      <UForm class="flex gap-2" @submit="handleCloseItemEdition">
        <UButton
          type="button"
          variant="ghost"
          color="neutral"
          icon="i-tabler-trash"
          @click="handleRemoveItem"
        />
        <UTextarea
          v-model="itemToEdit.title"
          variant="outline"
          class="flex-1"
          autofocus
          autoresize
          :rows="1"
          size="xl"
          :maxrows="3"
          :placeholder="$t('lists.new_list_item_placeholder')"
        />
        <UButton
          type="button"
          variant="ghost"
          color="neutral"
          icon="i-tabler-check"
          @click="handleFinishItemEdition"
        />
      </UForm>
    </ResponsiveDialog>
  </article>
</template>

<style scoped>
.ghost {
  opacity: 0.5;
}

.chosen {
  color: var(--ui-primary);
}

article::before {
  content: '';
  display: block;
  position: fixed;
  inset: 0 0 auto 0;
  width: 100%;
  height: 0.5rem;
  background-color: var(--ui-primary);
  z-index: 10;
}
</style>
