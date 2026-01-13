<script setup lang="ts">
import type { List } from '../../types/content'

// Component props definition
const props = defineProps<{
  list: List
}>()

const filteredContent = computed(() => {
  return props.list.items.slice(0, 5)
})

const isLong = computed(() => {
  return props.list.items.length > filteredContent.value.length
})

function handleEditlist() {
  navigateTo(`/lists/${props.list.id}`)
}
</script>

<template>
  <MasonryCard @click="handleEditlist">
    <NuxtLink :to="`/lists/${list.id}`">
      <!-- list card container -->
      <h3
        v-if="list.title"
        class="font-semibold"
      >
        {{ list.title }}
      </h3>
      <ul v-if="list.items">
        <li
          v-for="item in filteredContent"
          :key="item.position"
          class="border-b-1 border-neutral-300/30 dark:border-neutral-700/30 py-1 last:border-b-0 text-sm"
        >
          {{ item.title }}
        </li>
        <li
          v-if="isLong"
          class="py-2 text-neutral-600"
        >
          &#8230;
        </li>
      </ul>
      <!--       <footer>
        <span class="text-xs text-neutral-500">
          {{ $t('updated_at') }}
          <NuxtTime
            :datetime="props.list.updatedAt"
            date-style="long"
            time-style="short" />
        </span>
      </footer> -->
    </NuxtLink>
  </MasonryCard>
</template>
