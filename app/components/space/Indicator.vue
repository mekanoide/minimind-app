<script lang="ts" setup>
const spacesStore = useSpacesStore()
const { isDesktop } = useDeviceType()

const isSelectorOpen = ref(false)

const currentSpace = computed(() => spacesStore.currentSpace)
const pendingRequests = computed(() =>
  currentSpace.value ? spacesStore.pendingRequestsFor(currentSpace.value.id) : 0
)

function handleSelect() {
  isSelectorOpen.value = false
}
</script>

<template>
  <div class="flex min-w-0 items-center gap-1">
    <UiPopover v-model="isSelectorOpen" class="min-w-0 flex-1">
      <UTooltip :text="currentSpace?.name" :content="{ side: 'right' }">
        <UButton
          type="button"
          size="xl"
          class="relative w-full text-inverted font-normal justify-between font-bold border border-current!"
          :label="currentSpace?.name"
          trailing-icon="i-iconoven-chevron-down"
        >
        </UButton>
      </UTooltip>
      <template #content>
        <SpaceSelector :class="isDesktop ? 'w-72' : 'w-full'" @select="handleSelect" />
      </template>
    </UiPopover>
  </div>
</template>
