<script setup lang="ts">
const { t } = useI18n()

const model = defineModel<string>({ default: '' })
const isExpanded = ref(false)
const inputRef = ref<HTMLInputElement | null>(null)

function handleOpen() {
  isExpanded.value = true
  nextTick(() => {
    inputRef.value?.focus()
  })
}

function handleClose() {
  model.value = ''
  isExpanded.value = false
}
</script>

<template>
  <Transition appear>
    <UButton
      v-if="!isExpanded"
      :aria-label="t('search')"
      icon="i-mingcute-search-line"
      variant="ghost"
      color="neutral"
      size="xl"
      @click="handleOpen"
    />
    <UInput
      v-else
      ref="inputRef"
      v-model="model"
      :placeholder="t('search_placeholder')"
      icon="i-mingcute-search-line"
      size="xl"
      autofocus
      class="w-full"
      :ui="{ trailing: 'pe-1' }"
    >
      <template #trailing>
        <UButton
          icon="i-mingcute-close-line"
          variant="link"
          color="neutral"
          :aria-label="$t('clear')"
          @click="handleClose"
        />
      </template>
    </UInput>
  </Transition>
</template>
