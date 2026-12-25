<script lang="ts" setup>
import type { Space } from '../../../types/v6'
import { SharedSpaceMoveError } from '../../utils/errors'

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

const isCurrentSpace = (space: Space) => space.id === spacesStore.currentSpace?.id

async function handleSelectSpace(space: Space) {
  const pending = spacesStore.pendingMove
  if (!pending) return

  // A shared Space is out of bounds on both sides; the store throws for the
  // same reason, so a second caller cannot desync a document either.
  if (!spacesStore.canMoveContentToSpace(space.id)) {
    toast.add({
      title: t('spaces.move_shared_blocked'),
      icon: 'i-iconoven-alert-triangle'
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
      icon: 'i-iconoven-check'
    })
  } catch (cause) {
    toast.add({
      title:
        cause instanceof SharedSpaceMoveError
          ? t('spaces.move_shared_blocked')
          : t('sharing.error'),
      icon: 'i-iconoven-alert-triangle'
    })
  } finally {
    spacesStore.clearPendingMove()
  }
}
</script>

<template>
  <UiDialog v-model="isOpen" :title="$t('move_to_another_context')">
    <ul class="space-y-2">
      <li v-for="space in spacesStore.spaces" :key="space.id">
        <UButton
          variant="solid"
          size="xl"
          class="w-full flex text-inverted items-center justify-between gap-2"
          :disabled="isCurrentSpace(space)"
          :aria-current="isCurrentSpace(space) ? 'true' : undefined"
          :style="{
            backgroundColor: `var(--color-context-${space.color}-bg)`
          }"
          @click="handleSelectSpace(space)"
        >
          <span class="flex-1 truncate text-left">
            {{ space.name }}
          </span>
          <UIcon
            v-if="isCurrentSpace(space)"
            name="i-iconoven-check"
            class="ml-auto"
            size="24"
            aria-hidden="true"
          />
        </UButton>
      </li>
    </ul>
  </UiDialog>
</template>
