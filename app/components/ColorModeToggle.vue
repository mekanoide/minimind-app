<template>
  <button
    class="p-2 rounded-3xl hover:bg-gray-100 dark:hover:bg-gray-800"
    :aria-label="$t('toggleColorMode')"
    @click="toggleColorMode"
  >
    <Icon
      :name="
        colorMode.value === 'dark'
          ? 'i-mingcute-sun-line'
          : 'i-mingcute-moon-line'
      "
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
