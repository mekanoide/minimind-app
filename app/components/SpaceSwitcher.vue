<script lang="ts" setup>
import type { Space } from '../../types/v6'
import { SharedSpaceMoveError } from '../utils/errors'

const spacesStore = useSpacesStore()

const { t } = useI18n()
const toast = useToast()
const { openConfirmation } = useConfirmation()

const isOpen = computed({
  get: () => spacesStore.isSwitchingSpaces,
  set: (value) => {
    if (!value) {
      spacesStore.clearPendingMove()
    } else {
      spacesStore.isSwitchingSpaces = value
    }
  }
})

const isCurrentSpace = (space: Space) =>
  space.id === spacesStore.currentSpace?.id

async function handleSelectSpace(space: Space) {
  const pending = spacesStore.pendingMove
  if (!pending) return

  // A shared Space is out of bounds on both sides; the store throws for the
  // same reason, so a second caller cannot desync a document either.
  if (!spacesStore.canMoveContentToSpace(space.id)) {
    toast.add({
      title: t('spaces.move_shared_blocked'),
      icon: 'i-mingcute-alert-line'
    })
    spacesStore.clearPendingMove()
    return
  }

  spacesStore.isSwitchingSpaces = false

  const confirmed = await openConfirmation({
    title: t('move_confirmation_title', { context: space.name }),
    description: t('move_confirmation_description', {
      count: pending.ids.length,
      context: space.name
    })
  })

  if (!confirmed) {
    spacesStore.clearPendingMove()
    return
  }

  try {
    await spacesStore.moveDocumentsToSpace(pending.ids, space)
    toast.add({
      title: t('moved_successfully'),
      icon: 'i-mingcute-check-line'
    })
  } catch (cause) {
    toast.add({
      title:
        cause instanceof SharedSpaceMoveError
          ? t('spaces.move_shared_blocked')
          : t('sharing.error'),
      icon: 'i-mingcute-alert-line'
    })
  } finally {
    spacesStore.clearPendingMove()
  }
}
</script>

<template>
  <ResponsiveDialog v-model="isOpen">
    <ul class="space-y-2">
      <li v-for="space in spacesStore.spaces" :key="space.id">
        <UButton
          variant="solid"
          size="xl"
          class="w-full flex text-inverted items-center justify-between gap-2"
          :disabled="isCurrentSpace(space)"
          :style="{
            backgroundColor: `var(--color-context-${space.color})`
          }"
          @click="handleSelectSpace(space)"
        >
          <span class="flex-1 truncate text-left">
            {{ space.name }}
          </span>
          <UIcon
            v-if="isCurrentSpace(space)"
            name="i-mingcute-check-line"
            class="ml-auto"
            size="24"
          />
        </UButton>
      </li>
    </ul>
  </ResponsiveDialog>
</template>
