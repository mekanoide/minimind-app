<script setup lang="ts">
import { useListsStore } from '../../stores/lists'
import type * as list_1 from '../../../types/list'
import draggable from 'vuedraggable'

definePageMeta({
  layout: 'headerless'
})

const route = useRoute()
const listsStore = useListsStore()

const { t } = useI18n()

const list = ref<list_1.List | null>(null)
const isShowingMenu = ref<boolean>(false)

const menuItems = [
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

const listItems = computed({
  get() {
    if (!list.value) return []

    return [...list.value.content].toSorted(
      (a, b) => (a.position ?? 0) - (b.position ?? 0)
    )
  },
  set(newItems: list_1.ListItem[]) {
    if (!list.value) return
    console.log('newItems', newItems)
    const updatedListOrder = updateListOrder(newItems)
    list.value.content = updatedListOrder
  }
})

function updateListOrder(items: list_1.ListItem[]): list_1.ListItem[] {
  return items.map((item, index) => {
    return {
      ...item,
      position: index
    }
  })
}

async function handleExport() {
  if (!list.value) return

  /*   const blob = new Blob([list.value.content], { type: 'text/markdown' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${list.value.title || 'list'}.md`
  a.click()
  URL.revokeObjectURL(url) */
}

function handleMoveToAnotherContext() {
  // TODO: implement move to another context
}

async function updateList() {
  if (!list.value || !list.value.id) return

  const rawList = toRaw(list.value)

  const listUpdates = {
    ...rawList,
    content: rawList.content ? [...rawList.content] : []
  }
  await listsStore.updateList(listUpdates)
}

onMounted(async () => {
  const listId = route.params.id as string
  try {
    list.value = await listsStore.getListById(listId)
  } catch (error) {
    console.error(error)
  }
})

function handleBack() {
  navigateTo('/lists')
}

function handleItemUpdate(updatedItem: list_1.ListItem, index: number) {
  if (!list.value) return

  console.log(updatedItem)

  if (!updatedItem.title.trim()) {
    list.value.content.splice(index, 1)
  } else {
    list.value.content[index] = updatedItem
  }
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

function handleRemoveItem(index: number) {
  if (!list.value) return
  list.value.content.splice(index, 1)
  list.value.content = updateListOrder(list.value.content)
}

function handleAddNewItem(item: Partial<list_1.ListItem>) {
  if (!list.value || !item.title) return
  const newItem: list_1.ListItem = {
    ...item,
    position: list.value.content.length
  } as list_1.ListItem
  list.value.content.push(newItem)
}

// Observe changes in content and title
watchDebounced(
  list,
  () => {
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
    <PageHeader>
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
        class="flex-1"
        :placeholder="$t('title_placeholder')"
        tag="h1"
      />
      <LazyAdaptativeMenu
        v-model="isShowingMenu"
        :items="menuItems"
      />
    </PageHeader>
    <div class="flex flex-col px-4 pb-24 mt-16">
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
            @update:model-value="handleItemUpdate(listItem, index)"
            @delete="handleRemoveItem(index)"
          />
        </template>
      </draggable>
      <NewListItem
        class="py-4 sticky bottom-0 z-0 dark:bg-neutral-800 bg-neutral-100"
        :disabled="listItems.length >= 999"
        @add="handleAddNewItem"
      />
    </div>
  </article>
</template>

<style scoped>
.ghost {
  opacity: 0.5;
}

.chosen {
  color: var(--ui-primary);
}
</style>
