<script lang="ts" setup>
const isActive = ref<boolean>(false)

const model = defineModel<string>()
</script>

<template>
  <UInput
    v-model="model"
    type="search"
    name="search"
    icon="i-tabler-search"
    variant="outline"
    color="neutral"
    size="xl"
    placeholder="Search"
    class="transition-all duration-200 ease-in-out"
    :class="{ 'w-12': !isActive, 'w-full': isActive }"
    @focus="isActive = true"
    @blur="isActive = false"
  />
</template>

<style scoped></style>
