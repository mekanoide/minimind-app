<script lang="ts" setup>
const { variant } = defineProps<{
  /** `mobile` inverts the colours for the primary top bar; `icon` hides the
      Space name for the shell rail. */
  variant?: 'mobile' | 'icon' | null
}>()
const isIcon = computed(() => variant === 'icon')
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
    <UiPopover v-model="isSelectorOpen" :class="isIcon ? 'w-full' : 'min-w-0 flex-1'">
      <UTooltip :text="currentSpace?.name" :content="{ side: 'right' }">
        <button
          type="button"
          class="flex justify-center gap-2 p-2 hover:bg-inverted/10 transition-color duration-200 rounded-xl text-inverted"
          :aria-label="isIcon && currentSpace ? currentSpace.name : $t('contexts.selector_title')"
        >
          <LogoIcon width="24" v-if="variant !== 'mobile'" />
          <span v-if="!isIcon" class="flex-1 text-left truncate font-bold">
            {{ currentSpace?.name }}
          </span>
          <span
            v-if="pendingRequests > 0"
            class="rounded-full text-sm px-2 py-0.5 shrink-0"
            :aria-label="$t('spaces.pending_requests', { count: pendingRequests })"
          >
            {{ pendingRequests }}
          </span>
        </button>
      </UTooltip>
      <template #content>
        <SpaceSelector :class="isDesktop ? 'w-72' : 'w-full'" @select="handleSelect" />
      </template>
    </UiPopover>
  </div>
</template>
