<script setup lang="ts">
import { useListsStore } from '../../stores/lists'
import { useContextsStore } from '../../stores/contexts'
import type { SortConfig } from '../../../types/sorting'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

const listsStore = useListsStore()
const contextsStore = useContextsStore()

const { t } = useI18n()

async function handleAddList() {
  try {
    const list = await listsStore.addNewList(
      `${t('lists.new_list')} ${new Date().toLocaleString()}`
    )
    navigateTo(`/lists/${list?.id}`)
  } catch (error) {
    console.error(error)
  }
}

const sortOptions = [
  {
    label: t('title'),
    value: 'title'
  },
  {
    label: t('created'),
    value: 'creation'
  },
  {
    label: t('last_modified'),
    value: 'modification'
  }
]

const sortConfig = computed({
  get: () =>
    ({
      by: listsStore.sortBy,
      order: listsStore.sortOrder
    } as SortConfig),
  set: (value: SortConfig) => {
    if (value.by !== listsStore.sortBy) {
      listsStore.setSortBy(value.by)
    }
    if (value.order !== listsStore.sortOrder) {
      listsStore.toggleSortOrder()
    }
  }
})

onMounted(() => {
  listsStore.loadLists()
  listsStore.loadSortPreferences()
})

watch(
  () => contextsStore.currentContext,
  () => {
    listsStore.loadLists()
  },
  { immediate: true }
)
</script>

<template>
  <div class="space-y-4">
    <DashboardHeader :title="$t('lists.title')">
      <template #left>
        <SortSelector
          v-model="sortConfig"
          :options="sortOptions"
        />
      </template>
      <template #right>
        <AddButton
          :label="$t('lists.add')"
          icon="i-tabler-list"
          @add="handleAddList"
        />
      </template>
    </DashboardHeader>
    <CardContainer v-if="listsStore.lists.length > 0">
      <ListPreview
        v-for="list in listsStore.sortedLists"
        :key="list.id"
        :list="list"
      />
    </CardContainer>
    <EmptyNotice
      v-else
      :title="$t('lists.no_lists')"
    />
    <AddButton
      v-if="!isDesktop"
      :label="$t('lists.add')"
      icon="i-tabler-list"
      @add="handleAddList"
    />
  </div>
</template>
