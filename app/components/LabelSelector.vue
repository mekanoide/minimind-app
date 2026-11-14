<script lang="ts" setup>
import { useLabelsStore } from '../stores/labels'

const { t } = useI18n()
const labelsStore = useLabelsStore()

const model = defineModel<string[]>({ required: true })
const searchQuery = ref('')

onMounted(() => {
  labelsStore.loadLabels()
})

const filteredLabels = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const matches = q
    ? labelsStore.labels.filter((l) => l.name.toLowerCase().includes(q))
    : labelsStore.labels
  // Applied labels first: the document's own labels are visible in the
  // dropdown without scrolling past the rest of the Space's labels.
  return [...matches].sort(
    (a, b) =>
      Number(model.value.includes(b.id)) - Number(model.value.includes(a.id))
  )
})

const canCreateLabel = computed(() => {
  const name = searchQuery.value.trim()
  if (!name) return false
  return !labelsStore.labels.some(
    (l) => l.name.toLowerCase() === name.toLowerCase()
  )
})

function toggleLabel(labelId: string) {
  if (model.value.includes(labelId)) {
    model.value = model.value.filter((id) => id !== labelId)
  } else {
    model.value = [...model.value, labelId]
  }
}

async function handleCreateLabel() {
  const name = searchQuery.value.trim()
  if (!name) return
  const label = await labelsStore.addNewLabel(name)
  if (label) {
    model.value = [...model.value, label.id]
    searchQuery.value = ''
  }
}
</script>

<template>
  <div class="min-w-56 grid gap-2">
    <UInput
      v-model="searchQuery"
      :placeholder="t('labels_placeholder')"
      icon="i-mingcute-search-line"
      size="lg"
      class="w-full col-1 row-2 md:row-1"
      autofocus
      variant="subtle"
      :maxlength="128"
    />
    <div class="max-h-[50dvh] overflow-y-auto col-1 row-1 md:row-2">
      <UButton
        v-for="label in filteredLabels"
        :key="label.id"
        class="w-full justify-between truncate"
        :class="{ 'text-primary': model.includes(label.id) }"
        variant="ghost"
        color="neutral"
        size="lg"
        :label="label.name"
        :title="label.name"
        :trailing-icon="model.includes(label.id) ? 'i-mingcute-check-line' : ''"
        @click="toggleLabel(label.id)"
      />
      <p
        v-if="filteredLabels.length === 0 && !canCreateLabel"
        class="text-sm text-neutral-500 px-2 py-1"
      >
        {{ t('no_labels') }}
      </p>
    </div>
    <UButton
      v-if="canCreateLabel"
      class="w-full col-1 row-1 md:row-2"
      variant="outline"
      color="neutral"
      icon="i-mingcute-add-line"
      size="lg"
      :label="t('labels_create', { name: searchQuery.trim() })"
      @click="handleCreateLabel"
    />
  </div>
</template>
