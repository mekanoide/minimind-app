<script lang="ts" setup>
import { useLabelsStore } from '../stores/labels'

const labelsStore = useLabelsStore()

const model = defineModel<string[]>({ required: true })

onMounted(() => {
  labelsStore.loadLabels()
})

async function handleAddLabel(name: string) {
  try {
    const createdLabel = await labelsStore.addNewLabel(name)
    console.log('created label', createdLabel)
  } catch (error) {
    console.error(error)
  }
}
</script>

<template>
  <section>
    <form>
      <UFormField :label="$t('labels_label')">
        <UInputMenu
          v-model="model"
          create-item
          value-key="id"
          label-key="name"
          multiple
          size="xl"
          color="primary"
          :items="labelsStore.labels"
          class="w-full"
          :placeholder="$t('labels_placeholder')"
          @create="handleAddLabel"
        />
      </UFormField>
    </form>
  </section>
</template>
