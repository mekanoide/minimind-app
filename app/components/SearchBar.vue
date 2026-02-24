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

function handleClear() {
  model.value = ''
}
</script>

<template>
  <Transition appear>
    <UButton
      v-if="!isExpanded"
      :aria-label="t('search')"
      icon="i-tabler-search"
      variant="outline"
      color="neutral"
      size="xl"
      @click="handleOpen"
    />
    <UInput
      v-else
      ref="inputRef"
      v-model="model"
      :placeholder="t('search_placeholder')"
      icon="i-tabler-search"
      size="xl"
      autofocus
      class="w-48 lg:w-64"
      :ui="{ trailing: 'pe-1' }"
    >
      <template #trailing>
        <UButton
          icon="i-tabler-x"
          variant="link"
          color="neutral"
          :aria-label="$t('clear')"
          @click="handleClose"
        />
      </template>
    </UInput>
  </Transition>
  <!--
      <UButton
        icon="i-tabler-x"
        variant="ghost"
        color="neutral"
        size="xl"
        @click="handleClose"
      /> -->
</template>
