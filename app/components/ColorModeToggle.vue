<template>
  <button
    class="p-2 rounded-3xl hover:bg-gray-100 dark:hover:bg-gray-800"
    @click="toggleColorMode"
    :aria-label="$t('toggleColorMode')"
  >
    <Icon
      :name="colorMode.value === 'dark' ? 'i-tabler-sun' : 'i-tabler-moon'"
      class="w-5 h-5"
    />
  </button>
</template>

<script setup lang="ts">
const colorMode = useColorMode()

const toggleColorMode = () => {
  colorMode.preference = colorMode.value === 'dark' ? 'light' : 'dark'
}
</script>
