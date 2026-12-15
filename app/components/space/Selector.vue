<script setup lang="ts">
import { useSpacesStore } from '../../stores/spaces'
import type { Space } from '../../../types/v6'
import { VueDraggable } from 'vue-draggable-plus'
import { MAX_SPACES } from '../../constants/spaces'
import { hasJoinIntent } from '../../constants/join'

const spacesStore = useSpacesStore()

const { t } = useI18n()

const emit = defineEmits<{
  (e: 'select'): void
}>()

const canAddNewSpace = computed(() => {
  return spacesStore.spaces.length < MAX_SPACES
})

// The invitee's unfinished join lives in sessionStorage; the selector only
// points back at /join, which owns the flow and the Space name.
const hasPendingInvitation = ref(false)

onMounted(() => {
  hasPendingInvitation.value = hasJoinIntent()
})

async function openPendingInvitation() {
  emit('select')
  await navigateTo('/join')
}

const orderedSpaces = computed({
  get: () => [...spacesStore.spaces].toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0)),
  set: (value) => spacesStore.updateSpaceOrder(value as Space[])
})

const isAdding = ref(false)

function startAddSpace() {
  if (!canAddNewSpace.value) return
  isAdding.value = true
}

/** Creating a Space selects it, so the switcher has nothing left to choose. */
async function handleSpaceCreated(space: Space) {
  isAdding.value = false
  await spacesStore.setCurrentSpace(space)
  emit('select')
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex items-center justify-between gap-2">
      <h3 class="flex-1 font-bold text-lg ml-2">{{ t('contexts.title') }}</h3>
      <UButton
        variant="ghost"
        color="neutral"
        icon="i-iconoven-sliders"
        :aria-label="t('manage_spaces')"
        :title="t('manage_spaces')"
        to="/spaces"
        @click="emit('select')"
      />
    </div>
    <VueDraggable
      v-model="orderedSpaces"
      :animation="200"
      :delay="200"
      ghost-class="ghost"
      chosen-class="chosen"
      class="space-y-2"
    >
      <SpaceItem
        v-for="space in orderedSpaces"
        :key="space.id"
        :space="space"
        @select="emit('select')"
      />
    </VueDraggable>
    <footer class="flex flex-col items-center gap-2">
      <SpaceAddInput
        v-if="isAdding"
        class="w-full"
        @created="handleSpaceCreated"
        @cancel="isAdding = false"
      />
      <UButton
        v-else
        color="neutral"
        size="lg"
        class="self-center rounded-xl"
        variant="outline"
        :disabled="!canAddNewSpace"
        :label="$t('contexts.new_context')"
        icon="i-iconoven-plus"
        @click="startAddSpace"
      />
      <UButton
        v-if="hasPendingInvitation"
        color="primary"
        size="lg"
        class="self-center rounded-xl"
        variant="ghost"
        :label="$t('spaces.pending_invitations')"
        icon="i-iconoven-mail"
        @click="openPendingInvitation"
      />
    </footer>
  </section>
</template>
